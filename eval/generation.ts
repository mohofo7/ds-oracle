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
import { analyzeImports } from "../lib/generate/analyze";
import { generationMarkdown, libraryQueries, type GenerationRun, type Query } from "./metrics";
import { generateWithRepairs, setup, type Attempt } from "./run";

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
  const { deps, validate, close } = await setup(library);
  const { chat, catalog } = deps;

  const run: GenerationRun = { library, provider: chat.id, date: new Date().toISOString(), maxRetries, perQuery: [] };
  try {
    for (const q of queries) {
      const t0 = performance.now();
      let usage = { input: 0, output: 0 };
      const attempts: Attempt[] = [];
      try {
        const r = await generateWithRepairs(q.query, deps, validate, maxRetries, attempts);
        usage = r.usage;
        const code = attempts.at(-1)!.code;
        const a = analyzeImports(code, catalog);
        run.perQuery.push({
          id: q.id,
          recall: q.expected.filter((e) => a.used.includes(e)).length / q.expected.length,
          precision: a.used.length ? a.used.filter((u) => q.expected.includes(u)).length / a.used.length : 0,
          used: a.used,
          missing: q.expected.filter((e) => !a.used.includes(e)),
          unknownImports: a.unknown,
          ok: true,
          attempts: attempts.map(({ problems }) => ({ problems })),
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
          error: (e as Error).message.slice(0, 200), attempts: attempts.map(({ problems }) => ({ problems })), firstPass: false, final: false, retries: Math.max(0, attempts.length - 1),
          tokens: usage, ms: performance.now() - t0, code: "",
        });
      }
      const r = run.perQuery.at(-1)!;
      console.log(`${r.ok ? (r.final ? "PASS" : "FAIL") : " ERR"}  ${q.id.padEnd(22)} problems ${r.attempts.map((x) => x.problems.length).join(" → ") || "-"}  recall ${r.recall.toFixed(2)}${r.error ? `  ${r.error}` : ""}`);
    }
  } finally {
    await close();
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
