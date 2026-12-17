import type { Catalog } from "../catalog";
import type { Plan } from "../generate/prompts";
import { cosine } from "../retrieve";
import type { CorpusId, GuidelineChunk, GuidelineIndex } from "./types";

export const PER_SOURCE = 3, MAX_CHUNKS = 8, MAX_TOKENS = 2500, MIN_SCORE = 0.25, ALIAS_BOOST = 0.1;

export interface GuidelineSettings { builtin: boolean; sources: CorpusId[]; custom?: string }
export const DEFAULT_GUIDELINES: GuidelineSettings = { builtin: true, sources: [] };
export interface LoadedSource { chunks: GuidelineChunk[]; index: GuidelineIndex }

/** Component name -> page slugs that document the same pattern across sources. */
export const ALIASES: Record<string, string[]> = {
  "alert-dialog": ["modal", "dialog", "confirmation-dialog"],
  dialog: ["modal", "dialog", "confirmation-dialog"],
  sheet: ["modal", "dialog", "side-panel"],
  drawer: ["modal", "dialog", "side-panel"],
  alert: ["notification", "inline-notification", "notification-banner", "banner", "inline-message"],
  sonner: ["notification", "toast-notification", "toast"],
  toast: ["notification", "toast-notification", "toast"],
  button: ["button", "buttons"],
  input: ["text-input", "text-field", "form-field", "input"],
  textarea: ["textarea", "text-area", "text-input"],
  select: ["select", "dropdown"],
  checkbox: ["checkbox", "checkboxes"],
  "radio-group": ["radio", "radios", "radio-button"],
  table: ["data-table", "table"],
  tabs: ["tabs", "tabs-navigation"],
  breadcrumb: ["breadcrumb", "breadcrumbs"],
  pagination: ["pagination"],
  accordion: ["accordion"],
  progress: ["progress-bar", "progress-indicator"],
  skeleton: ["loading", "skeleton-states"],
  form: ["forms", "form-pattern", "form"],
};

const slugOf = (id: string) => id.slice(id.indexOf("/") + 1).split("#")[0];

export function guidelineQuery(request: string, plan: Plan, catalog: Catalog): string {
  const title = (n: string) => catalog.components.find((c) => c.name === n)?.title ?? n;
  const parts = plan.parts.map((p) => `${p.name}: ${p.purpose} (${p.components.map(title).join(", ")})`);
  return [request, ...parts].join("\n");
}

export function rankSource(queryVector: number[], src: LoadedSource, componentNames: string[], k = PER_SOURCE) {
  const byId = new Map(src.chunks.map((c) => [c.id, c]));
  const slugs = new Set(componentNames.flatMap((n) => ALIASES[n] ?? []));
  return src.index.items
    .flatMap((it) => {
      const chunk = byId.get(it.id);
      return chunk ? [{ chunk, score: cosine(queryVector, it.vector) + (slugs.has(slugOf(chunk.id)) ? ALIAS_BOOST : 0) }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** Round-robin by rank across sources (first source first in each round) so every source gets a share of the cap. */
export function pickGuidelines(perSource: { chunk: GuidelineChunk; score: number }[][]): GuidelineChunk[] {
  const lists = perSource.map((s) => s.filter((h) => h.score >= MIN_SCORE));
  const out: GuidelineChunk[] = [];
  let tokens = 0;
  for (let rank = 0; out.length < MAX_CHUNKS && lists.some((l) => rank < l.length); rank++) {
    for (const l of lists) {
      if (rank >= l.length || out.length >= MAX_CHUNKS) continue;
      const { chunk } = l[rank];
      const t = Math.ceil((chunk.heading.length + chunk.text.length) / 4);
      if (tokens + t > MAX_TOKENS) continue;
      out.push(chunk);
      tokens += t;
    }
  }
  return out;
}
