/** What eval:generation and pnpm gallery share: load a library, generate, and validate + repair like the app. */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { loadChatConfig, loadEmbedConfig } from "../lib/config";
import type { Catalog, Tokens } from "../lib/catalog";
import { generate, repairFeedback, revise, type GenerateDeps } from "../lib/generate/pipeline";
import { reviewCode } from "../lib/generate/review";
import type { GuidelineSettings } from "../lib/guidelines/retrieve";
import type { UsedGuideline } from "../lib/guidelines/types";
import { selectGuidelines, type ActiveGuidelines } from "../lib/server/guidelines";
import { uxLint } from "../lib/validate/ux-lint";
import type { Plan } from "../lib/generate/prompts";
import type { LibraryId } from "../lib/libraries";
import { createChatProvider, createEmbeddingProvider } from "../lib/providers";
import { createRetriever, dataDirOf } from "../lib/retrieve";
import { lint } from "../lib/validate/lint";
import { formatProblems, isMechanical, renderProblems, type Problem } from "../lib/validate/problems";
import { createTypechecker } from "../lib/validate/typecheck";
import { buildTypeBundle } from "../lib/validate/types-bundle";
import { createRenderer } from "./render";
import type { BrandKit } from "../lib/brand/kit";
import { summarize } from "../lib/brand/kit";
import { toFrameBrand } from "../lib/brand/frame";
import { brandDts } from "../lib/brand/module";

const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;

export interface GuidelineEval { settings: GuidelineSettings; off: boolean }
export type Review = (code: string, request: string, plan: Plan) => Promise<{ problems: Problem[]; usage: { input: number; output: number } }>;

/** The configured chat provider, the library's data, search hints when an index exists, and the app's checks. With `off`, repo guidelines are excluded too. */
export async function setup(library: LibraryId, guidelines: GuidelineEval = { settings: { builtin: true, sources: [] }, off: false }, brand?: BrandKit) {
  const catalog = { id: library, ...readJson<Catalog>(path.join(dataDirOf(library), "components.json")) };
  const tokens = readJson<Tokens>(path.join(dataDirOf(library), "tokens.json"));
  const chat = createChatProvider(loadChatConfig());
  const typecheck = createTypechecker(ts, buildTypeBundle(process.cwd(), library));
  const renderer = await createRenderer(library);
  if (brand) await renderer.setBrand(toFrameBrand(brand));
  const brandTypes = brand ? { brandDts: brandDts(brand.images.map((i) => i.name)) } : {};
  let search: GenerateDeps["search"];
  try {
    const r = createRetriever(createEmbeddingProvider(loadEmbedConfig()), dataDirOf(library));
    search = async (q, k) => (await r.search(q, k)).map((h) => h.component.name);
  } catch (e) {
    console.warn(`Search hints off: ${(e as Error).message}`);
  }
  const { settings, off } = guidelines;
  const select = (request: string, plan: Plan) => selectGuidelines(request, plan, catalog, settings, { includeCustom: !off });
  const validate = async (code: string): Promise<Problem[]> => [
    ...lint(code, catalog), ...typecheck(code, brandTypes), ...renderProblems(await renderer.render(code)), ...(settings.builtin ? uxLint(code, library) : []),
  ];
  const review: Review = async (code, request, plan) => {
    const r = await reviewCode(code, request, await select(request, plan), chat);
    return { problems: r.problems, usage: { input: r.usage.inputTokens, output: r.usage.outputTokens } };
  };
  // The yardstick is the same for every setting: UX lint plus a review against the built-in rules only.
  let builtinOnly: ActiveGuidelines | undefined;
  const yardstick = async (first: string, final: string, request: string, plan: Plan) => {
    builtinOnly ??= await selectGuidelines(request, plan, catalog, { builtin: true, sources: [] }, { includeCustom: false });
    const r = await reviewCode(final, request, builtinOnly, chat);
    return { uxFirst: uxLint(first, library).length, uxFinal: uxLint(final, library).length, reviewFinal: r.problems.length, usage: r.usage };
  };
  return { deps: { chat, catalog, tokens, search, guidelines: select, ...(brand && { brand: summarize(brand) }) } satisfies GenerateDeps, validate, review, yardstick, close: () => renderer.close() };
}

export interface Attempt {
  code: string;
  problems: Problem[];
}

/** Plan and generate, then validate and feed problems back up to maxRetries times. Attempts are in order. */
export async function generateWithRepairs(
  prompt: string,
  deps: GenerateDeps,
  validate: (code: string) => Promise<Problem[]>,
  maxRetries: number,
  attempts: Attempt[] = [],
  review?: Review,
): Promise<{ plan: Plan; attempts: Attempt[]; usage: { input: number; output: number }; guidelines: UsedGuideline[] }> {
  const usage = { input: 0, output: 0 };
  let plan: Plan | undefined;
  let code = "";
  let used: UsedGuideline[] = [];
  for await (const ev of generate(prompt, deps)) {
    if (ev.type === "plan") plan = ev.plan;
    if (ev.type === "context") used = ev.guidelines;
    if (ev.type === "done") {
      code = ev.code;
      usage.input += ev.usage.inputTokens;
      usage.output += ev.usage.outputTokens;
    }
  }
  if (!plan || !code) throw new Error("no output");
  for (;;) {
    let problems = await validate(code);
    // Same rule as the studio: review only clean code, never on the last attempt, and only with guidelines active.
    if (review && !problems.some(isMechanical) && attempts.length < maxRetries) {
      const r = await review(code, prompt, plan);
      problems = [...problems, ...r.problems];
      usage.input += r.usage.input;
      usage.output += r.usage.output;
    }
    attempts.push({ code, problems });
    if (!problems.length || attempts.length > maxRetries) break;
    for await (const ev of revise(prompt, plan, code, repairFeedback(formatProblems(problems)), deps)) {
      if (ev.type === "done") {
        code = ev.code;
        usage.input += ev.usage.inputTokens;
        usage.output += ev.usage.outputTokens;
      }
    }
  }
  return { plan, attempts, usage, guidelines: used };
}
