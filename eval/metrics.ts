/** Share of expected items found in the top k results. */
export function recallAtK(results: string[], expected: string[], k: number): number {
  if (expected.length === 0) return 1;
  const top = new Set(results.slice(0, k));
  return expected.filter((e) => top.has(e)).length / expected.length;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export interface RetrievalRun {
  provider: string;
  dimensions: number;
  date: string;
  k: number;
  recall: number;
  msPerQuery: number;
  perQuery: { id: string; recall: number; missing: string[]; top: string[] }[];
}

/** Markdown comparison across providers: overall plus per-query recall. */
export function retrievalMarkdown(runs: RetrievalRun[]): string {
  if (!runs.length) return "No runs yet.\n";
  const k = runs[0].k;
  const head = `| Query | ${runs.map((r) => `\`${r.provider}\``).join(" | ")} |\n|---|${runs.map(() => "---:").join("|")}|`;
  const ids = runs[0].perQuery.map((q) => q.id);
  const rows = ids.map((id) => `| ${id} | ${runs.map((r) => (r.perQuery.find((q) => q.id === id)?.recall ?? NaN).toFixed(2)).join(" | ")} |`);
  const overall = `| **Overall recall@${k}** | ${runs.map((r) => `**${r.recall.toFixed(3)}**`).join(" | ")} |`;
  const latency = `| ms / query | ${runs.map((r) => r.msPerQuery.toFixed(0)).join(" | ")} |`;
  return [head, overall, latency, ...rows].join("\n") + "\n";
}
