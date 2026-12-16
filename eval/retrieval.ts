/**
 * pnpm eval:retrieval [--library shadcn|mantine]: recall@5 per query and overall for the configured embedding provider.
 * Saves eval/results/retrieval-<library>-<provider>.json and rebuilds eval/results/retrieval-<library>.md from all saved runs,
 * so running it after `pnpm ingest` with another EMBED_* config adds a column.
 */
import fs from "node:fs";
import path from "node:path";
import { loadEmbedConfig } from "../lib/config";
import { createEmbeddingProvider } from "../lib/providers";
import { createRetriever, dataDirOf } from "../lib/retrieve";
import { libraryQueries, mean, recallAtK, retrievalMarkdown, type Query, type RetrievalRun } from "./metrics";

const K = 5;
const RESULTS = path.resolve("eval/results");

async function main() {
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
