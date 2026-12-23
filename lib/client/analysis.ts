"use client";

import type { LibraryId } from "../libraries";
import type { System, SystemInfo } from "../system/system";
import type { UiState } from "../ui-states";
import type { Problem } from "../validate/problems";

export interface Analysis {
  problems: Problem[];
  used: { name: string; title: string; docsUrl: string }[];
  /** The extra states the code can show. */
  states: UiState[];
  /** The code with JSX line markers, for the preview. */
  annotated: string;
}

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve: (data: never) => void; reject: (e: Error) => void }>();

/** One call to the analysis Web Worker (started on first use). */
function call<T>(message: object): Promise<T> {
  if (!worker) {
    worker = new Worker("/preview/build/analysis-worker.js");
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.error) p?.reject(new Error(e.data.error));
      else p?.resolve(e.data as never);
    };
  }
  const id = ++nextId;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, ...message });
  });
}

/** Typecheck + lint (the first call per library loads about 1 MB of gzipped types). With `system`, against the user's own components. */
export async function analyze(code: string, library: LibraryId = "shadcn", opts: { ux?: boolean; brandImages?: string[]; system?: System } = {}): Promise<Analysis> {
  const a = await call<Partial<Analysis>>({ code, library, ...opts });
  return { problems: a.problems ?? [], used: a.used ?? [], states: a.states ?? [], annotated: a.annotated ?? code };
}

/** Read uploaded components: their API for the model, compiled modules for the preview, and what had to be left out. */
export const readComponents = async (system: System): Promise<SystemInfo> => (await call<{ info: SystemInfo }>({ type: "system", system })).info;
