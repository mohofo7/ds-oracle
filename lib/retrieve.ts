import fs from "node:fs";
import path from "node:path";
import type { LibraryId } from "./libraries";
import type { Catalog, ComponentRecord, VectorIndex } from "./catalog";
import type { EmbeddingProvider } from "./providers/types";

export interface SearchHit {
  component: ComponentRecord;
  /** cosine + boost + related */
  score: number;
  /** Similarity to the whole query, averaged with the best-matching clause when the query has several. */
  cosine: number;
  boost: number;
  /** Credit for being used in the examples of a top hit (a Label in Input's examples). */
  related: number;
}

export class IndexMismatchError extends Error {}

export const NAME_BOOST = 0.3;
/** Weight of co-usage credit, and how many top hits pass it on. Tuned on eval/queries.json. */
export const RELATED_WEIGHT = 0.8;
const RELATED_FROM = 3;

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Names of components mentioned in the query as whole words ("alert dialog", "alert-dialog",
 * "AlertDialog", "tabs"). A name inside a longer matched name ("dialog" in "alert dialog") gets half.
 */
export function nameBoosts(query: string, components: ComponentRecord[]): Map<string, number> {
  const q = ` ${words(query.replace(/([a-z])([A-Z])/g, "$1 $2"))} `;
  const hits = components
    .map((c) => ({ name: c.name, phrase: words(c.name) }))
    .filter(({ phrase }) => new RegExp(` ${phrase}(s|es)? `).test(q));
  const out = new Map<string, number>();
  for (const h of hits) {
    const inside = hits.some((o) => o !== h && o.phrase.length > h.phrase.length && ` ${o.phrase} `.includes(` ${h.phrase} `));
    out.set(h.name, inside ? NAME_BOOST / 2 : NAME_BOOST);
  }
  return out;
}

/** A page request split into its parts: "a login form with email and a sign in button" gives 4 clauses. */
export const clauses = (query: string) =>
  query.split(/[,;.]|\b(?:and|with|plus|or|that|for|to|of)\b/i).map((s) => s.trim()).filter((s) => s.length > 2);

const coUsageCache = new WeakMap<Catalog, Map<string, Map<string, number>>>();
/** For each component, the share of its examples that use each other component. */
export function coUsage(catalog: Catalog): Map<string, Map<string, number>> {
  const hit = coUsageCache.get(catalog);
  if (hit) return hit;
  const owner = new Map<string, string>();
  for (const c of catalog.components) for (const e of c.exports) if (/^[A-Z]/.test(e)) owner.set(e, c.name);
  const out = new Map<string, Map<string, number>>();
  for (const c of catalog.components) {
    const m = new Map<string, number>();
    for (const ex of c.examples) {
      const used = new Set<string>();
      for (const t of ex.code.matchAll(/<([A-Z]\w*)/g)) { const o = owner.get(t[1]); if (o && o !== c.name) used.add(o); }
      for (const u of used) m.set(u, (m.get(u) ?? 0) + 1 / c.examples.length);
    }
    out.set(c.name, m);
  }
  coUsageCache.set(catalog, out);
  return out;
}

/**
 * Hybrid search over an in-memory index: cosine similarity (to the whole query and its best clause), a boost for
 * exact name mentions, and credit for components the top hits' examples use.
 */
export function search(query: string, queryVector: number[], index: VectorIndex, catalog: Catalog, k = 5, clauseVectors: number[][] = []): SearchHit[] {
  const byName = new Map(catalog.components.map((c) => [c.name, c]));
  const boosts = nameBoosts(query, catalog.components);
  const base = index.items.flatMap((item) => {
    const component = byName.get(item.name);
    if (!component) return [];
    const full = cosine(queryVector, item.vector);
    const cos = clauseVectors.length ? (full + Math.max(...clauseVectors.map((v) => cosine(v, item.vector)))) / 2 : full;
    const boost = boosts.get(item.name) ?? 0;
    return [{ component, cosine: cos, boost, related: 0, score: cos + boost }];
  });
  const co = coUsage(catalog);
  const top = [...base].sort((a, b) => b.score - a.score).slice(0, RELATED_FROM);
  for (const h of base) {
    for (const t of top) if (t !== h) h.related = Math.max(h.related, Math.max(0, t.score) * (co.get(t.component.name)?.get(h.component.name) ?? 0));
    h.related *= RELATED_WEIGHT;
    h.score += h.related;
  }
  return base.sort((a, b) => b.score - a.score).slice(0, k);
}

export function checkIndex(index: VectorIndex, provider: EmbeddingProvider): void {
  const { id, dimensions } = index.provider;
  if (id !== provider.id || (provider.dimensions && dimensions !== provider.dimensions)) {
    throw new IndexMismatchError(
      `The index was built with ${id} (${dimensions} dims) but the configured embedding provider is ` +
        `${provider.id}${provider.dimensions ? ` (${provider.dimensions} dims)` : ""}. Run pnpm ingest.`,
    );
  }
}

export interface Retriever {
  catalog: Catalog;
  provider: EmbeddingProvider;
  search(query: string, k?: number): Promise<SearchHit[]>;
}

/** Where `pnpm ingest` writes a library's catalog, tokens and index. */
export const dataDirOf = (id: LibraryId) => path.join(/*turbopackIgnore: true*/ process.cwd(), "data", id);

/** Load a library's data/ once and check it matches the provider. Throws IndexMismatchError on mismatch. */
export function createRetriever(provider: EmbeddingProvider, dataDir = dataDirOf("shadcn")): Retriever {
  const readJson = <T>(f: string): T => {
    const p = path.join(/*turbopackIgnore: true*/ dataDir, f);
    // data/ is shipped with outputFileTracingIncludes in next.config.ts.
    if (!fs.existsSync(/*turbopackIgnore: true*/ p)) throw new IndexMismatchError(`${path.relative(process.cwd(), path.join(dataDir, f))} is missing. Run pnpm ingest.`);
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as T;
  };
  const catalog = readJson<Catalog>("components.json");
  const index = readJson<VectorIndex>("index.json");
  checkIndex(index, provider);
  return {
    catalog,
    provider,
    async search(query, k = 5) {
      const parts = clauses(query);
      const [v, ...pv] = await provider.embed(parts.length > 1 ? [query, ...parts] : [query], "query");
      if (v.length !== index.provider.dimensions) checkIndex(index, provider);
      return search(query, v, index, catalog, k, pv);
    },
  };
}
