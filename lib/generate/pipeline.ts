import type { Catalog, ComponentRecord, Tokens } from "../catalog";
import { completeJson } from "../providers/structured";
import type { ChatProvider, Usage } from "../providers/types";
import { extractCode } from "./analyze";
import { generatorSystem, generatorUser, PlanSchema, plannerSystem, plannerUser, type Plan } from "./prompts";

export type GenerateEvent =
  | { type: "plan"; plan: Plan; unknownCandidates: string[] }
  | { type: "context"; components: string[] }
  | { type: "code"; delta: string }
  | { type: "done"; code: string; usage: Usage; ms: { plan: number; generate: number } };

export interface GenerateDeps {
  chat: ChatProvider;
  catalog: Catalog;
  tokens: Tokens;
  /** Optional semantic search; its top names are passed to the planner as hints. */
  search?: (query: string, k: number) => Promise<string[]>;
}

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

export function contextFor(plan: Plan, catalog: Catalog): ComponentRecord[] {
  const wanted = new Set(plan.parts.flatMap((p) => p.components));
  return catalog.components.filter((c) => wanted.has(c.name));
}

/** Planner (structured) then generator (streamed). Yields events for the API route and the eval. */
export async function* generate(request: string, deps: GenerateDeps): AsyncGenerator<GenerateEvent> {
  const usage = { inputTokens: 0, outputTokens: 0 };
  const add = (u: Usage) => {
    usage.inputTokens += u.inputTokens;
    usage.outputTokens += u.outputTokens;
  };

  const t0 = performance.now();
  const hints = deps.search ? await deps.search(request, 10).catch(() => []) : [];
  const planned = await completeJson(
    deps.chat,
    { system: plannerSystem(deps.catalog), messages: [{ role: "user", content: plannerUser(request, hints) }], maxTokens: 1500, temperature: 0 },
    PlanSchema,
    "ui_plan",
  );
  add(planned.usage);
  const { plan, unknown } = cleanPlan(planned.data, deps.catalog);
  yield { type: "plan", plan, unknownCandidates: unknown };

  const docs = contextFor(plan, deps.catalog);
  yield { type: "context", components: docs.map((d) => d.name) };

  const t1 = performance.now();
  let reply = "";
  for await (const chunk of deps.chat.stream({
    system: generatorSystem(deps.catalog, docs, deps.tokens),
    messages: [{ role: "user", content: generatorUser(request, plan) }],
    maxTokens: 8000,
    temperature: 0.2,
  })) {
    if (chunk.type === "text") {
      reply += chunk.text;
      yield { type: "code", delta: chunk.text };
    } else add(chunk.usage);
  }
  yield { type: "done", code: extractCode(reply), usage, ms: { plan: t1 - t0, generate: performance.now() - t1 } };
}
