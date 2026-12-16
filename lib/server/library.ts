import fs from "node:fs";
import path from "node:path";
import type { Catalog, Tokens } from "../catalog";
import type { LibraryId } from "../libraries";
import { dataDirOf, IndexMismatchError } from "../retrieve";
import { getRetriever } from "./retriever";

const libs = new Map<LibraryId, { catalog: Catalog; tokens: Tokens }>();

/** data/<library>/components.json and tokens.json, loaded once. */
export function getLibrary(id: LibraryId = "shadcn"): { catalog: Catalog; tokens: Tokens } {
  const cached = libs.get(id);
  if (cached) return cached;
  const read = <T>(f: string): T => {
    const p = path.join(dataDirOf(id), f);
    if (!fs.existsSync(/*turbopackIgnore: true*/ p)) throw new IndexMismatchError(`data/${id}/${f} is missing. Run pnpm ingest.`);
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as T;
  };
  const lib = { catalog: { id, ...read<Catalog>("components.json") }, tokens: read<Tokens>("tokens.json") };
  libs.set(id, lib);
  return lib;
}

/**
 * Semantic search hints for the planner. Generation still works without an index
 * (the planner sees the whole catalog), so a missing or stale index only logs once per library.
 */
const warned = new Set<LibraryId>();
export function searchHintsFor(id: LibraryId) {
  return async (query: string, k: number): Promise<string[]> => {
    try {
      return (await getRetriever(id).search(query, k)).map((h) => h.component.name);
    } catch (e) {
      if (!warned.has(id)) console.warn(`[generate] search hints off for ${id}: ${(e as Error).message}`);
      warned.add(id);
      return [];
    }
  };
}
