import type { Plan } from "../generate/plan";
import type { CorpusId, UsedGuideline } from "../guidelines/types";
import { LIBRARIES, type LibraryId } from "../libraries";
import type { System } from "../system/system";
import type { ChatImage } from "../providers/types";

export interface SavedTurn {
  role: "user" | "assistant";
  text: string;
  /** The turn shows the design's attached image. */
  image?: boolean;
  /** Problems found per attempt (assistant turns): [2, 0] means one repair fixed two problems. */
  attempts?: number[];
  /** Guideline findings per attempt, counted apart from `attempts`. */
  guidelineAttempts?: number[];
}

export interface Version {
  id: number;
  label: string;
  code: string;
}

/** A design as kept in this browser. Pasted guidelines and the brand kit stay out: they are kept per tab only. */
export interface SavedDesign {
  id: string;
  title: string;
  updated: number;
  library: LibraryId;
  provider: string;
  request: string;
  instructions: string[];
  plan: Plan | null;
  code: string;
  turns: SavedTurn[];
  versions: Version[];
  usedGuidelines: UsedGuideline[];
  guidelines?: { builtin: boolean; sources: CorpusId[] };
  image?: ChatImage;
  /** The user's own components, when the design uses them instead of `library`: it can't render without them. */
  system?: System;
}

export type DesignSummary = Pick<SavedDesign, "id" | "title" | "updated"> & { library: string };
export const summarizeDesign = ({ id, title, updated, library, system }: SavedDesign): DesignSummary => ({ id, title, updated, library: system?.name ?? LIBRARIES[library].title });

/** The saved designs, and the last uploaded components (one record). */
const STORES = ["designs", "system"] as const;

/** IndexedDB, not localStorage: a design can carry a 3 MB screenshot, and localStorage holds about 5 MB in all. */
async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>, store: (typeof STORES)[number] = "designs"): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("dso", 2);
    open.onupgradeneeded = () => STORES.filter((s) => !open.result.objectStoreNames.contains(s)).forEach((s) => open.result.createObjectStore(s, { keyPath: "id" }));
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = op(tx.objectStore(store));
      // On complete, not on success: a full disk only shows when the transaction commits.
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Newest first. */
export const listDesigns = async (): Promise<DesignSummary[]> =>
  (await run<SavedDesign[]>("readonly", (s) => s.getAll())).map(summarizeDesign).sort((a, b) => b.updated - a.updated);
export const getDesign = (id: string) => run<SavedDesign | undefined>("readonly", (s) => s.get(id));
export const putDesign = (d: SavedDesign) => run("readwrite", (s) => s.put(d));
export const deleteDesign = (id: string) => run("readwrite", (s) => s.delete(id));

/** The uploaded components, kept for the next visit. */
export const getSystem = async () => (await run<{ system: System } | undefined>("readonly", (s) => s.get("current"), "system"))?.system;
export const putSystem = (system: System | null) => (system ? run("readwrite", (s) => s.put({ id: "current", system }), "system") : run("readwrite", (s) => s.delete("current"), "system"));
