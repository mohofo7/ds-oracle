import { CORPUS_IDS, type CorpusId } from "../lib/guidelines/types";
import { DEFAULT_GUIDELINES, type GuidelineSettings } from "../lib/guidelines/retrieve";
import { isLibraryId, LIBRARY_IDS, type LibraryId } from "../lib/libraries";
import { isMechanical, type Problem } from "../lib/validate/problems";

/** `--guidelines off|builtin,carbon,...` (default built-in only): settings, whether guidelines are fully off, and a result label. */
export function parseGuidelinesArg(argv: string[]): { settings: GuidelineSettings; off: boolean; label: string } {
  const i = argv.indexOf("--guidelines");
  if (i < 0) return { settings: { ...DEFAULT_GUIDELINES, sources: [] }, off: false, label: "builtin" };
  const names = (argv[i + 1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (names.length === 1 && names[0] === "off") return { settings: { builtin: false, sources: [] }, off: true, label: "off" };
  const bad = names.filter((n) => n !== "builtin" && !CORPUS_IDS.includes(n as CorpusId));
  if (!names.length || bad.length) throw new Error(`--guidelines must be "off" or a comma list of builtin, ${CORPUS_IDS.join(", ")}`);
  const builtin = names.includes("builtin");
  const sources = CORPUS_IDS.filter((c) => names.includes(c));
  return { settings: { builtin, sources }, off: false, label: [...(builtin ? ["builtin"] : []), ...sources].join("+") };
}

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
  /** Older runs have none: shadcn. */
  library?: LibraryId;
  provider: string;
  /** Guidelines label: off, builtin, builtin+carbon, ... Older runs have none: off. */
  guidelines: string;
  /** Repo guideline pages that were active. */
  customFiles: string[];
  date: string;
  maxRetries: number;
  perQuery: {
    id: string;
    /** Yardstick, built-in rules for every setting: UX lint findings in the first and final code, review findings in the final code. */
    uxFirst: number;
    uxFinal: number;
    reviewFinal: number;
    /** Share of expected components the final code imports. */
    recall: number;
    /** Share of imported components that were expected. */
    precision: number;
    used: string[];
    missing: string[];
    unknownImports: string[];
    /** Generation finished (no API or parse failure). */
    ok: boolean;
    error?: string;
    /** Problems found at each attempt; the last is the final code's. */
    attempts: { problems: { source: string; line?: number; message: string }[] }[];
    firstPass: boolean;
    final: boolean;
    retries: number;
    tokens: { input: number; output: number };
    ms: number;
    code: string;
  }[];
}

export function generationSummary(run: GenerationRun) {
  const q = run.perQuery;
  const share = (f: (x: (typeof q)[number]) => boolean) => (q.length ? q.filter(f).length / q.length : 0);
  // Success counts mechanical problems only; ux and guideline findings are advice.
  const clean = (x: (typeof q)[number], a: (typeof q)[number]["attempts"][number] | undefined) => x.ok && !!a && !a.problems.some((p) => isMechanical(p as Problem));
  return {
    firstPass: share((x) => clean(x, x.attempts[0])),
    final: share((x) => clean(x, x.attempts.at(-1))),
    uxFirst: mean(q.map((x) => x.uxFirst ?? 0)),
    uxFinal: mean(q.map((x) => x.uxFinal ?? 0)),
    reviewFinal: mean(q.map((x) => x.reviewFinal ?? 0)),
    retries: mean(q.map((x) => x.retries)),
    recall: mean(q.map((x) => x.recall)),
    precision: mean(q.map((x) => x.precision)),
    withUnknownImports: q.filter((x) => x.unknownImports.length).length,
    failed: q.filter((x) => !x.ok).length,
    tokens: mean(q.map((x) => x.tokens.input + x.tokens.output)),
    ms: mean(q.map((x) => x.ms)),
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function generationMarkdown(runs: GenerationRun[]): string {
  if (!runs.length) return "No runs yet.\n";
  const rows = runs.map((r) => {
    const s = generationSummary(r);
    return `| \`${r.provider}\` | ${r.guidelines ?? "off"} | ${r.perQuery.length} | ${pct(s.firstPass)} | ${pct(s.final)} | ${s.retries.toFixed(2)} | ${s.recall.toFixed(2)} | ${s.precision.toFixed(2)} | ${s.uxFirst.toFixed(1)} → ${s.uxFinal.toFixed(1)} | ${s.reviewFinal.toFixed(1)} | ${s.withUnknownImports} | ${s.failed} | ${Math.round(s.tokens)} | ${(s.ms / 1000).toFixed(1)} |`;
  });
  const summary = [
    "| Chat provider | Guidelines | Queries | First-pass success | Final success | Avg retries | Component recall | Precision | UX lint (first → final) | Review findings (final) | Unknown imports | Failed | Tokens / query | s / query |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...rows,
  ].join("\n");
  const detail = runs
    .map((r) => [`\n### \`${r.provider}\` · ${r.guidelines ?? "off"}\n`, "| Query | Recall | Problems per attempt | Missing | Final problems |", "|---|---:|---|---|---|",
      ...r.perQuery.map((q) => {
        const last = q.attempts.at(-1)?.problems ?? [];
        const final = q.error ?? [...new Set(last.map((p) => `${p.source}: ${p.message.split(":")[0]}`))].join("; ");
        return `| ${q.id} | ${q.ok ? q.recall.toFixed(2) : "error"} | ${q.attempts.map((a) => a.problems.length).join(" → ")} | ${q.missing.join(", ")} | ${final.replace(/\|/g, "\\|").slice(0, 200)} |`;
      })].join("\n"))
    .join("\n");
  return `${summary}\n${detail}\n`;
}

/** One eval query; `mantine` lists the expected components when generating with Mantine. */
export interface Query { id: string; query: string; expected: string[]; mantine: string[] }

/** `--library shadcn|mantine` (default shadcn) and the queries with that library's expected components. */
export function libraryQueries(argv: string[], all: Query[]): { library: LibraryId; queries: { id: string; query: string; expected: string[] }[] } {
  const i = argv.indexOf("--library");
  const library = i > 0 ? argv[i + 1] : "shadcn";
  if (!isLibraryId(library)) throw new Error(`--library must be one of ${LIBRARY_IDS.join(", ")}`);
  return { library, queries: all.map((q) => ({ id: q.id, query: q.query, expected: library === "mantine" ? q.mantine : q.expected })) };
}
