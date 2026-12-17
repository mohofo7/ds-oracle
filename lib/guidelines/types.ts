export const CORPUS_IDS = ["carbon", "govuk", "primer"] as const;
export type CorpusId = (typeof CORPUS_IDS)[number];
export type GuidelineSource = "builtin" | CorpusId | "custom" | "pasted";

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
