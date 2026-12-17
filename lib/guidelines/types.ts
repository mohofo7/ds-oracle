export const CORPUS_IDS = ["carbon", "govuk", "primer"] as const;
export type CorpusId = (typeof CORPUS_IDS)[number];
export type GuidelineSource = "builtin" | CorpusId | "custom" | "pasted";

/** What the UI and gallery show for a guideline the generator was given. */
export interface UsedGuideline {
  id: string;
  source: GuidelineSource;
  page: string;
  heading: string;
  url: string;
}

/** Group by source in first-seen order (Object.groupBy is too new for older browsers). */
export const groupBySource = (items: UsedGuideline[]) =>
  [...items.reduce((m, g) => m.set(g.source, [...(m.get(g.source) ?? []), g]), new Map<GuidelineSource, UsedGuideline[]>())];

export interface GuidelineChunk {
  id: string;
  source: GuidelineSource;
  page: string;
  heading: string;
  text: string;
  url: string;
}

export interface GuidelineIndex {
  provider: { id: string; dimensions: number };
  items: { id: string; vector: number[] }[];
}

export const SOURCE_LABELS: Record<GuidelineSource, string> = {
  builtin: "Built-in rules",
  carbon: "IBM Carbon",
  govuk: "GOV.UK Design System",
  primer: "GitHub Primer",
  custom: "Your guidelines (repo)",
  pasted: "Your guidelines (pasted)",
};
