/**
 * pnpm eval:generation [--limit N]: runs the planner + generator for each eval query with the configured
 * chat provider and records which components the output used against the expected ones, plus imports
 * that don't exist. Saves eval/results/generation-<provider>.json (with the code, for the render eval)
 * and rebuilds eval/results/generation.md across providers.
 */
import fs from "node:fs";
import path from "node:path";
import { loadChatConfig, loadEmbedConfig } from "../lib/config";
import { analyzeImports } from "../lib/generate/analyze";
import { generate } from "../lib/generate/pipeline";
import { createChatProvider, createEmbeddingProvider } from "../lib/providers";
import type { Catalog, Tokens } from "../lib/catalog";
import { createRetriever } from "../lib/retrieve";
import { generationMarkdown, type GenerationRun } from "./metrics";

const RESULTS = path.resolve("eval/results");
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;

interface Query { id: string; query: string; expected: string[] }

async function main() {
  const limitArg = process.argv.indexOf("--limit");
  const queries = readJson<Query[]>("eval/queries.json").slice(0, limitArg > 0 ? Number(process.argv[limitArg + 1]) : undefined);
  const catalog = readJson<Catalog>("data/components.json");
  const tokens = readJson<Tokens>("data/tokens.json");
  const chat = createChatProvider(loadChatConfig());

  let search: ((q: string, k: number) => Promise<string[]>) | undefined;
  try {
    const r = createRetriever(createEmbeddingProvider(loadEmbedConfig()));
    search = async (q, k) => (await r.search(q, k)).map((h) => h.component.name);
  } catch (e) {
    console.warn(`Search hints off: ${(e as Error).message}`);
  }

  const run: GenerationRun = { provider: chat.id, date: new Date().toISOString(), perQuery: [] };
  for (const q of queries) {
    const t0 = performance.now();
    try {
      let done;
      for await (const ev of generate(q.query, { chat, catalog, tokens, search })) if (ev.type === "done") done = ev;
      if (!done) throw new Error("no output");
      const a = analyzeImports(done.code, catalog);
      const hit = q.expected.filter((e) => a.used.includes(e));
      run.perQuery.push({
        id: q.id,
        recall: hit.length / q.expected.length,
        precision: a.used.length ? a.used.filter((u) => q.expected.includes(u)).length / a.used.length : 0,
        used: a.used,
        missing: q.expected.filter((e) => !a.used.includes(e)),
        unknownImports: a.hasDefaultExport ? a.unknown : [...a.unknown, "(no default export)"],
        ok: true,
        tokens: { input: done.usage.inputTokens, output: done.usage.outputTokens },
        ms: performance.now() - t0,
        code: done.code,
      });
    } catch (e) {
      run.perQuery.push({ id: q.id, recall: 0, precision: 0, used: [], missing: q.expected, unknownImports: [], ok: false, error: (e as Error).message.slice(0, 200), tokens: { input: 0, output: 0 }, ms: performance.now() - t0, code: "" });
    }
    const r = run.perQuery.at(-1)!;
    console.log(`${r.ok ? r.recall.toFixed(2) : " ERR"}  ${q.id.padEnd(22)} ${r.error ?? [r.missing.length ? `missing: ${r.missing.join(", ")}` : "", r.unknownImports.length ? `unknown: ${r.unknownImports.join(", ")}` : ""].filter(Boolean).join("  ")}`);
  }

  fs.mkdirSync(RESULTS, { recursive: true });
  const slug = chat.id.replace(/[^a-zA-Z0-9.-]+/g, "_");
  fs.writeFileSync(path.join(RESULTS, `generation-${slug}.json`), JSON.stringify(run, null, 2) + "\n");
  const runs = fs.readdirSync(RESULTS).filter((f) => /^generation-.*\.json$/.test(f)).sort().map((f) => readJson<GenerationRun>(path.join(RESULTS, f)));
  fs.writeFileSync(path.join(RESULTS, "generation.md"), `# Generation eval\n\n${generationMarkdown(runs)}`);
  console.log(`\nWrote eval/results/generation.md (${runs.length} provider${runs.length > 1 ? "s" : ""})`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
