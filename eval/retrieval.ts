/**
 * pnpm eval:retrieval [--library shadcn|mantine]: recall@5 per query and overall for the configured embedding provider.
 * Saves eval/results/retrieval-<library>-<provider>.json and rebuilds eval/results/retrieval-<library>.md from all saved runs,
 * so running it after `pnpm ingest` with another EMBED_* config adds a column.
 *
 * pnpm eval:retrieval --guidelines: recall@3 per guideline source on eval/guideline-queries.json (expected = page slugs).
 * Needs pnpm ingest. Saves eval/results/guidelines-retrieval.md.
 */
import fs from "node:fs";
import path from "node:path";
import { loadEmbedConfig } from "../lib/config";
import { createEmbeddingProvider } from "../lib/providers";
import { createRetriever, dataDirOf } from "../lib/retrieve";
import { CORPUS_IDS, type GuidelineChunk, type GuidelineIndex } from "../lib/guidelines/types";
import { rankSource } from "../lib/guidelines/retrieve";
import { libraryQueries, mean, recallAtK, retrievalMarkdown, type Query, type RetrievalRun } from "./metrics";

const K = 5;
const RESULTS = path.resolve("eval/results");

/** recall@3 of expected page slugs per source, over the queries that expect something from it. */
async function guidelinesMain() {
  const queries = JSON.parse(fs.readFileSync("eval/guideline-queries.json", "utf8")) as { id: string; query: string; expected: Record<string, string[]> }[];
  const provider = createEmbeddingProvider(loadEmbedConfig());
  const slugOf = (id: string) => id.slice(id.indexOf("/") + 1).split("#")[0];
  const rows: string[] = [];
  const overall: string[] = [];
  const qv = await provider.embed(queries.map((q) => q.query), "query");
  for (const source of CORPUS_IDS) {
    const dir = path.join("data/guidelines", source);
    const chunks = JSON.parse(fs.readFileSync(path.join(dir, "chunks.json"), "utf8")) as GuidelineChunk[];
    const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")) as GuidelineIndex;
    const recalls: number[] = [];
    queries.forEach((q, i) => {
      const expected = q.expected[source];
      if (!expected) return;
      const top = [...new Set(rankSource(qv[i], { chunks, index }, [], 3).map((h) => slugOf(h.chunk.id)))];
      const r = recallAtK(top, expected, 3);
      recalls.push(r);
      rows.push(`| ${q.id} | ${source} | ${r.toFixed(2)} | ${top.join(", ")} |`);
    });
    overall.push(`| **${source}** | **${mean(recalls).toFixed(3)}** | ${recalls.length} |`);
    console.log(`${source}: recall@3 = ${mean(recalls).toFixed(3)} over ${recalls.length} queries`);
  }
  const md = `# Guideline retrieval eval (recall@3, ${provider.id})\n\n| Source | recall@3 | Queries |\n|---|---:|---:|\n${overall.join("\n")}\n\n| Query | Source | recall@3 | Top pages |\n|---|---|---:|---|\n${rows.join("\n")}\n`;
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, "guidelines-retrieval.md"), md);
  console.log("Wrote eval/results/guidelines-retrieval.md");
}

async function main() {
  if (process.argv.includes("--guidelines")) return guidelinesMain();
  const { library, queries } = libraryQueries(process.argv, JSON.parse(fs.readFileSync("eval/queries.json", "utf8")) as Query[]);
  const r = createRetriever(createEmbeddingProvider(loadEmbedConfig()), dataDirOf(library));
  await r.search("warm up", 1);

  const perQuery: RetrievalRun["perQuery"] = [];
  const t0 = performance.now();
  for (const q of queries) {
    const top = (await r.search(q.query, K)).map((h) => h.component.name);
    perQuery.push({ id: q.id, recall: recallAtK(top, q.expected, K), missing: q.expected.filter((e) => !top.includes(e)), top });
  }
  const run: RetrievalRun = {
    provider: r.provider.id,
    dimensions: r.provider.dimensions,
    date: new Date().toISOString(),
    k: K,
    recall: mean(perQuery.map((q) => q.recall)),
    msPerQuery: (performance.now() - t0) / queries.length,
    perQuery,
  };

  for (const q of perQuery) console.log(`${q.recall.toFixed(2)}  ${q.id.padEnd(22)} ${q.missing.length ? `missing: ${q.missing.join(", ")}` : ""}`);
  console.log(`\nrecall@${K} = ${run.recall.toFixed(3)}  (${r.provider.id}, ${run.msPerQuery.toFixed(0)} ms/query)`);

  fs.mkdirSync(RESULTS, { recursive: true });
  const slug = r.provider.id.replace(/[^a-zA-Z0-9.-]+/g, "_");
  fs.writeFileSync(path.join(RESULTS, `retrieval-${library}-${slug}.json`), JSON.stringify(run, null, 2) + "\n");
  const runs = fs.readdirSync(RESULTS).filter((f) => f.startsWith(`retrieval-${library}-`) && f.endsWith(".json")).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(RESULTS, f), "utf8")) as RetrievalRun);
  fs.writeFileSync(path.join(RESULTS, `retrieval-${library}.md`), `# Retrieval eval, ${library} (recall@${K})\n\n${retrievalMarkdown(runs)}`);
  console.log(`Wrote eval/results/retrieval-${library}.md (${runs.length} provider${runs.length > 1 ? "s" : ""})`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
