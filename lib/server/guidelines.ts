import fs from "node:fs";
import path from "node:path";
import type { Catalog } from "../catalog";
import type { Plan } from "../generate/prompts";
import {
  guidelineQuery, pickGuidelines, rankSource, type GuidelineSettings, type LoadedSource,
} from "../guidelines/retrieve";
import type { GuidelineChunk, GuidelineIndex } from "../guidelines/types";
import { getEmbeddingProvider } from "../providers";
import type { EmbeddingProvider } from "../providers/types";
import { checkIndex } from "../retrieve";

export interface ActiveGuidelines { builtin: GuidelineChunk[]; retrieved: GuidelineChunk[]; pasted?: string }

export const guidelineDataDir = () => path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "guidelines");

export interface GuidelineDeps { dir?: string; provider?: EmbeddingProvider }

const cache = new Map<string, LoadedSource | null>();
const warned = new Set<string>();
const warnOnce = (key: string, msg: string, scope = "") => {
  if (!warned.has(scope + key)) console.warn(`[generate] guidelines off for ${key}: ${msg}`);
  warned.add(scope + key);
};

const readJson = <T>(p: string): T | null =>
  fs.existsSync(/*turbopackIgnore: true*/ p) ? (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as T) : null;

/** chunks.json + index.json for one source; null (after one warning) when missing or stale. Provider match is checked per query. */
function loadSource(dir: string, id: string): LoadedSource | null {
  const key = path.join(dir, id);
  if (cache.has(key)) return cache.get(key)!;
  let src: LoadedSource | null = null;
  try {
    const chunks = readJson<GuidelineChunk[]>(path.join(key, "chunks.json"));
    const index = readJson<GuidelineIndex>(path.join(key, "index.json"));
    if (chunks && index) {
      const ids = new Set(chunks.map((c) => c.id));
      if (index.items.length === chunks.length && index.items.every((i) => ids.has(i.id))) src = { chunks, index };
      else warnOnce(id, "index.json does not match chunks.json. Run pnpm ingest.", dir);
    } else if (id !== "custom" || chunks) warnOnce(id, `${chunks ? "index.json" : "chunks.json"} is missing. Run pnpm ingest.`, dir);
  } catch (e) {
    warnOnce(id, (e as Error).message, dir);
  }
  cache.set(key, src);
  return src;
}

export async function selectGuidelines(
  request: string, plan: Plan, catalog: Catalog, settings: GuidelineSettings,
  opts: { includeCustom?: boolean } = {}, deps: GuidelineDeps = {},
): Promise<ActiveGuidelines> {
  const dir = deps.dir ?? guidelineDataDir();
  let builtin: GuidelineChunk[] = [];
  if (settings.builtin) {
    try {
      const raw = readJson<unknown>(path.join(dir, "builtin.json"));
      builtin = Array.isArray(raw) ? (raw as GuidelineChunk[]) : [];
    }
    catch (e) { warnOnce("builtin", (e as Error).message, dir); }
  }
  const pasted = settings.custom?.trim() || undefined;
  const ids = [...(opts.includeCustom === false ? [] : ["custom"]), ...settings.sources];
  const sources = ids.flatMap((id) => { const s = loadSource(dir, id); return s ? [{ id, s }] : []; });
  let retrieved: GuidelineChunk[] = [];
  if (sources.length) {
    try {
      const provider = deps.provider ?? getEmbeddingProvider();
      const [qv] = await provider.embed([guidelineQuery(request, plan, catalog)], "query");
      const names = plan.parts.flatMap((p) => p.components);
      const ok = sources.filter(({ id, s }) => {
        try { checkIndex({ provider: s.index.provider, items: [] }, provider); return true; }
        catch (e) { warnOnce(id, (e as Error).message, dir); return false; }
      });
      retrieved = pickGuidelines(ok.map(({ s }) => rankSource(qv, s, names)));
    } catch (e) {
      warnOnce("embedding", (e as Error).message);
    }
  }
  return { builtin, retrieved, ...(pasted ? { pasted } : {}) };
}

export const hasAnyGuidelines = (a: ActiveGuidelines) => a.builtin.length > 0 || a.retrieved.length > 0 || !!a.pasted;
