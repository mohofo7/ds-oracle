import type { Plan } from "../generate/plan";
import type { CorpusId, UsedGuideline } from "../guidelines/types";
import type { LibraryId } from "../libraries";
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
}

export type DesignSummary = Pick<SavedDesign, "id" | "title" | "updated" | "library">;
export const summarizeDesign = ({ id, title, updated, library }: SavedDesign): DesignSummary => ({ id, title, updated, library });

const STORE = "designs";

/** IndexedDB, not localStorage: a design can carry a 3 MB screenshot, and localStorage holds about 5 MB in all. */
async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("dso", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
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
