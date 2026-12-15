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

export interface GenerationRun {
  provider: string;
  date: string;
  perQuery: {
    id: string;
    /** Share of expected components the code imports. */
    recall: number;
    /** Share of imported components that were expected. */
    precision: number;
    used: string[];
    missing: string[];
    unknownImports: string[];
    ok: boolean;
    error?: string;
    tokens: { input: number; output: number };
    ms: number;
    code: string;
  }[];
}

export function generationSummary(run: GenerationRun) {
  const q = run.perQuery;
  return {
    recall: mean(q.map((x) => x.recall)),
    precision: mean(q.map((x) => x.precision)),
    withUnknownImports: q.filter((x) => x.unknownImports.length).length,
    failed: q.filter((x) => !x.ok).length,
    tokens: mean(q.map((x) => x.tokens.input + x.tokens.output)),
    ms: mean(q.map((x) => x.ms)),
  };
}

export function generationMarkdown(runs: GenerationRun[]): string {
  if (!runs.length) return "No runs yet.\n";
  const rows = runs.map((r) => {
    const s = generationSummary(r);
    return `| \`${r.provider}\` | ${r.perQuery.length} | ${s.recall.toFixed(2)} | ${s.precision.toFixed(2)} | ${s.withUnknownImports} | ${s.failed} | ${Math.round(s.tokens)} | ${(s.ms / 1000).toFixed(1)} |`;
  });
  const summary = [
    "| Chat provider | Queries | Component recall | Precision | Queries with unknown imports | Failed | Tokens / query | s / query |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...rows,
  ].join("\n");
  const detail = runs
    .map((r) => [`\n### \`${r.provider}\`\n`, "| Query | Recall | Missing | Unknown imports |", "|---|---:|---|---|",
      ...r.perQuery.map((q) => `| ${q.id} | ${q.ok ? q.recall.toFixed(2) : "error"} | ${q.missing.join(", ")} | ${q.unknownImports.join(", ") || q.error || ""} |`)].join("\n"))
    .join("\n");
  return `${summary}\n${detail}\n`;
}
