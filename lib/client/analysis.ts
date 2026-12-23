"use client";

import type { LibraryId } from "../libraries";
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
const pending = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();

/** Typecheck + lint in the analysis Web Worker (started on first use; the first call per library loads about 1 MB of gzipped types). */
export function analyze(code: string, library: LibraryId = "shadcn", opts: { ux?: boolean; brandImages?: string[] } = {}): Promise<Analysis> {
  if (!worker) {
    worker = new Worker("/preview/build/analysis-worker.js");
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string } & Partial<Analysis>>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (!p) return;
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve({ problems: e.data.problems ?? [], used: e.data.used ?? [], states: e.data.states ?? [], annotated: e.data.annotated ?? code });
    };
  }
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, code, library, ux: opts.ux, brandImages: opts.brandImages });
  });
}
