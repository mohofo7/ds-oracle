/** What eval:generation and pnpm gallery share: load a library, generate, and validate + repair like the app. */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { loadChatConfig, loadEmbedConfig } from "../lib/config";
import type { Catalog, Tokens } from "../lib/catalog";
import { generate, repairFeedback, revise, type GenerateDeps } from "../lib/generate/pipeline";
import type { Plan } from "../lib/generate/prompts";
import type { LibraryId } from "../lib/libraries";
import { createChatProvider, createEmbeddingProvider } from "../lib/providers";
import { createRetriever, dataDirOf } from "../lib/retrieve";
import { lint } from "../lib/validate/lint";
import { formatProblems, renderProblems, type Problem } from "../lib/validate/problems";
import { createTypechecker } from "../lib/validate/typecheck";
import { buildTypeBundle } from "../lib/validate/types-bundle";
import { createRenderer } from "./render";

const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;

/** The configured chat provider, the library's data, search hints when an index exists, and the app's checks. */
export async function setup(library: LibraryId) {
  const catalog = { id: library, ...readJson<Catalog>(path.join(dataDirOf(library), "components.json")) };
  const tokens = readJson<Tokens>(path.join(dataDirOf(library), "tokens.json"));
  const chat = createChatProvider(loadChatConfig());
  const typecheck = createTypechecker(ts, buildTypeBundle(process.cwd(), library));
  const renderer = await createRenderer(library);
  let search: GenerateDeps["search"];
  try {
    const r = createRetriever(createEmbeddingProvider(loadEmbedConfig()), dataDirOf(library));
    search = async (q, k) => (await r.search(q, k)).map((h) => h.component.name);
  } catch (e) {
    console.warn(`Search hints off: ${(e as Error).message}`);
  }
  const validate = async (code: string): Promise<Problem[]> => [...lint(code, catalog), ...typecheck(code), ...renderProblems(await renderer.render(code))];
  return { deps: { chat, catalog, tokens, search } satisfies GenerateDeps, validate, close: () => renderer.close() };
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
): Promise<{ plan: Plan; attempts: Attempt[]; usage: { input: number; output: number } }> {
  const usage = { input: 0, output: 0 };
  let plan: Plan | undefined;
  let code = "";
  for await (const ev of generate(prompt, deps)) {
    if (ev.type === "plan") plan = ev.plan;
    if (ev.type === "done") {
      code = ev.code;
      usage.input += ev.usage.inputTokens;
      usage.output += ev.usage.outputTokens;
    }
  }
  if (!plan || !code) throw new Error("no output");
  for (;;) {
    const problems = await validate(code);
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
  return { plan, attempts, usage };
}
