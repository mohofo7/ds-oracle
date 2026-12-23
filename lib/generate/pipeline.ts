import type { BrandSummary } from "../brand/kit";
import type { Catalog, ComponentRecord, Tokens } from "../catalog";
import type { UsedGuideline } from "../guidelines/types";
import type { ActiveGuidelines } from "../server/guidelines";
import { completeJson } from "../providers/structured";
import type { ChatImage, ChatProvider, Usage } from "../providers/types";
import { analyzeImports, extractCode } from "./analyze";
import { STATE_COMPONENTS } from "./states";
import { generatorSystem, generatorUser, PlanSchema, plannerSystem, plannerUser, type Plan } from "./prompts";

export type GenerateEvent =
  | { type: "plan"; plan: Plan; unknownCandidates: string[] }
  | { type: "context"; components: string[]; guidelines: UsedGuideline[] }
  | { type: "code"; delta: string }
  | { type: "done"; code: string; usage: Usage; ms: { plan: number; generate: number } };

export interface GenerateDeps {
  chat: ChatProvider;
  catalog: Catalog;
  tokens: Tokens;
  /** Optional semantic search; its top names are passed to the planner as hints. */
  search?: (query: string, k: number) => Promise<string[]>;
  /** Guidelines for the generator prompt; a failure here means no guidelines, never a failed turn. */
  guidelines?: (request: string, plan: Plan) => Promise<ActiveGuidelines>;
  /** The org's brand kit summary (names and labels only); absent means today's prompts, byte for byte. */
  brand?: BrandSummary;
  /** Also write loading, empty and error states, shown through a `state` prop. */
  states?: boolean;
}

// Room for a long file plus the thinking that newer models (Claude Sonnet 5.5) do by default within max_tokens.
const GENERATOR_MAX_TOKENS = 16000;

const usedGuidelines = (gl: ActiveGuidelines | undefined): UsedGuideline[] =>
  (gl ? [...gl.builtin, ...gl.retrieved] : []).map(({ id, source, page, heading, url }) => ({ id, source, page, heading, url }));

const activeGuidelines = (deps: GenerateDeps, request: string, plan: Plan): Promise<ActiveGuidelines | undefined> =>
  deps.guidelines ? deps.guidelines(request, plan).catch(() => undefined) : Promise.resolve(undefined);

/** Keep only catalog names in the plan; report the rest. */
export function cleanPlan(plan: Plan, catalog: Catalog): { plan: Plan; unknown: string[] } {
  const names = new Set(catalog.components.map((c) => c.name));
  const unknown = new Set<string>();
  const parts = plan.parts.map((p) => {
    const norm = p.components.map((c) => c.trim().toLowerCase().replace(/\s+/g, "-"));
    for (const c of norm) if (!names.has(c)) unknown.add(c);
    return { ...p, components: [...new Set(norm.filter((c) => names.has(c)))] };
  });
  return { plan: { ...plan, parts }, unknown: [...unknown] };
}

export function contextFor(plan: Plan, catalog: Catalog, states = false): ComponentRecord[] {
  const wanted = new Set([...plan.parts.flatMap((p) => p.components), ...(states ? STATE_COMPONENTS[catalog.id ?? "shadcn"] : [])]);
  return catalog.components.filter((c) => wanted.has(c.name));
}

/** Library components the code already uses stay available, even when the plan leaves them out (a pasted screen, a hand edit, another layout's draft). */
function keepUsed(plan: Plan, source: string, catalog: Catalog): Plan {
  const planned = new Set(plan.parts.flatMap((p) => p.components));
  const components = analyzeImports(source, catalog).used.filter((c) => !planned.has(c));
  if (!components.length) return plan;
  return { ...plan, parts: [...plan.parts, { name: "Already in the code", purpose: "Keep these where they fit", components, reason: "The code already uses them." }] };
}

/**
 * Planner (structured) then generator (streamed). Yields events for the API route and the eval.
 * With `source`, the code of an existing screen, both rewrite that screen instead of starting from nothing.
 * With `variation` (0 to 2), both follow that layout direction, to compare several drafts of one request.
 */
export async function* generate(request: string, deps: GenerateDeps, image?: ChatImage, source?: string, variation?: number): AsyncGenerator<GenerateEvent> {
  const images = image && [image];
  const usage = { inputTokens: 0, outputTokens: 0 };
  const add = (u: Usage) => {
    usage.inputTokens += u.inputTokens;
    usage.outputTokens += u.outputTokens;
  };

  const t0 = performance.now();
  const hints = deps.search && !source ? await deps.search(request, 10).catch(() => []) : [];
  const planned = await completeJson(
    deps.chat,
    { system: plannerSystem(deps.catalog), messages: [{ role: "user", content: plannerUser(request, hints, !!image, deps.brand, source, variation), images }], maxTokens: 1500, temperature: 0 },
    PlanSchema,
    "ui_plan",
  );
  add(planned.usage);
  const { plan: cleaned, unknown } = cleanPlan(planned.data, deps.catalog);
  const plan = source ? keepUsed(cleaned, source, deps.catalog) : cleaned;
  yield { type: "plan", plan, unknownCandidates: unknown };

  const docs = contextFor(plan, deps.catalog, deps.states);
  const gl = await activeGuidelines(deps, request, plan);
  yield { type: "context", components: docs.map((d) => d.name), guidelines: usedGuidelines(gl) };

  const t1 = performance.now();
  let reply = "";
  for await (const chunk of deps.chat.stream({
    system: generatorSystem(deps.catalog, docs, deps.tokens, gl, deps.brand, deps.states),
    messages: [{ role: "user", content: generatorUser(request, plan, !!image, source, variation), images }],
    maxTokens: GENERATOR_MAX_TOKENS,
    temperature: 0.2,
  })) {
    if (chunk.type === "text") {
      reply += chunk.text;
      yield { type: "code", delta: chunk.text };
    } else add(chunk.usage);
  }
  yield { type: "done", code: extractCode(reply), usage, ms: { plan: t1 - t0, generate: performance.now() - t1 } };
}

export type ReviseEvent = Exclude<GenerateEvent, { type: "plan" }>;

/**
 * Second and later turns on the same file: fix validation problems, or apply a follow-up instruction.
 * The generator sees the original request and plan, its previous code, and the feedback.
 */
export async function* revise(
  request: string,
  plan: Plan,
  code: string,
  feedback: string,
  deps: GenerateDeps,
  image?: ChatImage,
): AsyncGenerator<ReviseEvent> {
  const clean = keepUsed(cleanPlan(plan, deps.catalog).plan, code, deps.catalog);
  const docs = contextFor(clean, deps.catalog, deps.states);
  const gl = await activeGuidelines(deps, request, clean);
  yield { type: "context", components: docs.map((d) => d.name), guidelines: usedGuidelines(gl) };
  const t0 = performance.now();
  let reply = "";
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  for await (const chunk of deps.chat.stream({
    system: generatorSystem(deps.catalog, docs, deps.tokens, gl, deps.brand, deps.states),
    messages: [
      { role: "user", content: generatorUser(request, clean, !!image), images: image && [image] },
      { role: "assistant", content: "```tsx\n" + code.trim() + "\n```" },
      { role: "user", content: `${feedback}\n\nReply with the full updated file in one \`\`\`tsx block.` },
    ],
    maxTokens: GENERATOR_MAX_TOKENS,
    temperature: 0.2,
  })) {
    if (chunk.type === "text") {
      reply += chunk.text;
      yield { type: "code", delta: chunk.text };
    } else usage = chunk.usage;
  }
  yield { type: "done", code: extractCode(reply), usage, ms: { plan: 0, generate: performance.now() - t0 } };
}

export { repairFeedback } from "../validate/problems";
