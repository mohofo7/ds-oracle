/// <reference lib="webworker" />
// Analysis worker: typechecks and lints generated code off the main thread, lists the library
// components it uses, and makes the annotated copy the preview renders (for click-to-edit).
// Built into public/preview/build/analysis-worker.js by pnpm preview:build; loads types.json next to it.
// in:  { id, code }   out: { id, problems, used, annotated } | { id, error }
import ts from "typescript";
import { analyzeImports } from "../generate/analyze";
import type { Catalog } from "../catalog";
import { annotateLines } from "./annotate";
import { lint, type LintCatalog } from "./lint";
import { createTypechecker, type TypeBundle } from "./typecheck";

type WorkerCatalog = { components: (LintCatalog["components"][number] & { title: string; docsUrl: string })[] };

const ready = fetch(new URL("types.json", self.location.href)).then(async (r) => {
  const { bundle, catalog } = (await r.json()) as { bundle: TypeBundle; catalog: WorkerCatalog };
  return { check: createTypechecker(ts, bundle), catalog };
});

self.onmessage = async (e: MessageEvent<{ id: number; code: string }>) => {
  const { id, code } = e.data;
  try {
    const { check, catalog } = await ready;
    const used = analyzeImports(code, catalog as unknown as Catalog).used.map((name) => {
      const c = catalog.components.find((x) => x.name === name)!;
      return { name, title: c.title, docsUrl: c.docsUrl };
    });
    let annotated = code;
    try {
      annotated = annotateLines(code);
    } catch {
      // Unparseable code still goes to the preview, which reports the compile error.
    }
    self.postMessage({ id, problems: [...lint(code, catalog), ...check(code)], used, annotated });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
