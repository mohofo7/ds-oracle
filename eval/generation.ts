/**
 * pnpm eval:generation [--library shadcn|mantine] [--limit N] [--retries N]: for each eval query, plan + generate with the configured
 * chat provider, then validate (typecheck, lint, render + axe in the real preview frame) and repair up to
 * 3 times, like the app does. Records first-pass and final success, retries, component recall against the
 * expected components, imports that don't exist, tokens and latency. Saves
 * eval/results/generation-<library>-<provider>.json and rebuilds eval/results/generation-<library>.md across providers.
 * Needs pnpm preview:build.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { loadChatConfig, loadEmbedConfig } from "../lib/config";
import { analyzeImports } from "../lib/generate/analyze";
import { generate, repairFeedback, revise } from "../lib/generate/pipeline";
import type { Plan } from "../lib/generate/prompts";
import { createChatProvider, createEmbeddingProvider } from "../lib/providers";
import type { Catalog, Tokens } from "../lib/catalog";
import { createRetriever, dataDirOf } from "../lib/retrieve";
import { lint } from "../lib/validate/lint";
import { formatProblems, renderProblems, type Problem } from "../lib/validate/problems";
import { createTypechecker } from "../lib/validate/typecheck";
import { buildTypeBundle } from "../lib/validate/types-bundle";
import { generationMarkdown, libraryQueries, type GenerationRun, type Query } from "./metrics";
import { createRenderer } from "./render";

const RESULTS = path.resolve("eval/results");
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : undefined;
};

async function main() {
  const maxRetries = arg("--retries") ?? 3;
  const { library, queries: all } = libraryQueries(process.argv, readJson<Query[]>("eval/queries.json"));
  const queries = all.slice(0, arg("--limit"));
  const catalog = { id: library, ...readJson<Catalog>(path.join(dataDirOf(library), "components.json")) };
  const tokens = readJson<Tokens>(path.join(dataDirOf(library), "tokens.json"));
  const chat = createChatProvider(loadChatConfig());
  const typecheck = createTypechecker(ts, buildTypeBundle(process.cwd(), library));
  const renderer = await createRenderer(library);

  let search: ((q: string, k: number) => Promise<string[]>) | undefined;
  try {
    const r = createRetriever(createEmbeddingProvider(loadEmbedConfig()), dataDirOf(library));
    search = async (q, k) => (await r.search(q, k)).map((h) => h.component.name);
  } catch (e) {
    console.warn(`Search hints off: ${(e as Error).message}`);
  }

  const validate = async (code: string): Promise<Problem[]> => [
    ...lint(code, catalog),
    ...typecheck(code),
    ...renderProblems(await renderer.render(code)),
  ];

  const run: GenerationRun = { library, provider: chat.id, date: new Date().toISOString(), maxRetries, perQuery: [] };
  try {
    for (const q of queries) {
      const t0 = performance.now();
      const usage = { input: 0, output: 0 };
      const attempts: GenerationRun["perQuery"][number]["attempts"] = [];
      try {
        let plan: Plan | undefined;
        let code = "";
        for await (const ev of generate(q.query, { chat, catalog, tokens, search })) {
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
          attempts.push({ problems });
          if (!problems.length || attempts.length > maxRetries) break;
          for await (const ev of revise(q.query, plan, code, repairFeedback(formatProblems(problems)), { chat, catalog, tokens })) {
            if (ev.type === "done") {
              code = ev.code;
              usage.input += ev.usage.inputTokens;
              usage.output += ev.usage.outputTokens;
            }
          }
        }
        const a = analyzeImports(code, catalog);
        run.perQuery.push({
          id: q.id,
          recall: q.expected.filter((e) => a.used.includes(e)).length / q.expected.length,
          precision: a.used.length ? a.used.filter((u) => q.expected.includes(u)).length / a.used.length : 0,
          used: a.used,
          missing: q.expected.filter((e) => !a.used.includes(e)),
          unknownImports: a.unknown,
          ok: true,
          attempts,
          firstPass: attempts[0].problems.length === 0,
          final: attempts.at(-1)!.problems.length === 0,
          retries: attempts.length - 1,
          tokens: usage,
          ms: performance.now() - t0,
          code,
        });
      } catch (e) {
        run.perQuery.push({
          id: q.id, recall: 0, precision: 0, used: [], missing: q.expected, unknownImports: [], ok: false,
          error: (e as Error).message.slice(0, 200), attempts, firstPass: false, final: false, retries: Math.max(0, attempts.length - 1),
          tokens: usage, ms: performance.now() - t0, code: "",
        });
      }
      const r = run.perQuery.at(-1)!;
      console.log(`${r.ok ? (r.final ? "PASS" : "FAIL") : " ERR"}  ${q.id.padEnd(22)} problems ${r.attempts.map((x) => x.problems.length).join(" → ") || "-"}  recall ${r.recall.toFixed(2)}${r.error ? `  ${r.error}` : ""}`);
    }
  } finally {
    await renderer.close();
  }

  fs.mkdirSync(RESULTS, { recursive: true });
  const slug = chat.id.replace(/[^a-zA-Z0-9.-]+/g, "_");
  fs.writeFileSync(path.join(RESULTS, `generation-${library}-${slug}.json`), JSON.stringify(run, null, 2) + "\n");
  const runs = fs.readdirSync(RESULTS).filter((f) => f.startsWith(`generation-${library}-`) && f.endsWith(".json")).sort().map((f) => readJson<GenerationRun>(path.join(RESULTS, f)));
  fs.writeFileSync(path.join(RESULTS, `generation-${library}.md`), `# Generation eval, ${library}\n\n${generationMarkdown(runs)}`);
  console.log(`\nWrote eval/results/generation-${library}.md (${runs.length} provider${runs.length > 1 ? "s" : ""})`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
