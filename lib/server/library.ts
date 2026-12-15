import fs from "node:fs";
import path from "node:path";
import type { Catalog, Tokens } from "../catalog";
import { IndexMismatchError } from "../retrieve";
import { getRetriever } from "./retriever";

let lib: { catalog: Catalog; tokens: Tokens } | undefined;

/** data/components.json and data/tokens.json, loaded once. */
export function getLibrary(): { catalog: Catalog; tokens: Tokens } {
  if (lib) return lib;
  const read = <T>(f: string): T => {
    const p = path.join(process.cwd(), "data", f);
    if (!fs.existsSync(/*turbopackIgnore: true*/ p)) throw new IndexMismatchError(`data/${f} is missing. Run pnpm ingest.`);
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as T;
  };
  return (lib = { catalog: read("components.json"), tokens: read("tokens.json") });
}

/**
 * Semantic search hints for the planner. Generation still works without an index
 * (the planner sees the whole catalog), so a missing or stale index only logs once.
 */
let warned = false;
export async function searchHints(query: string, k: number): Promise<string[]> {
  try {
    return (await getRetriever().search(query, k)).map((h) => h.component.name);
  } catch (e) {
    if (!warned) console.warn(`[generate] search hints off: ${(e as Error).message}`);
    warned = true;
    return [];
  }
}
