/// <reference lib="webworker" />
// Analysis worker: typechecks and lints generated code off the main thread, lists the library
// components it uses, and makes the annotated copy the preview renders (for click-to-edit).
// Built into public/preview/build/analysis-worker.js by pnpm preview:build; loads <library>/types.json next to it.
// in:  { id, code, library, ux?, brandImages? }   out: { id, problems, used, states, annotated } | { id, error }
import ts from "typescript";
import { brandDts } from "../brand/module";
import { analyzeImports } from "../generate/analyze";
import { statesIn } from "../generate/states";
import type { Catalog } from "../catalog";
import { isLibraryId, type LibraryId } from "../libraries";
import { annotateLines } from "./annotate";
import { lint, type LintCatalog } from "./lint";
import { uxLint } from "./ux-lint";
import { createTypechecker, type TypeBundle } from "./typecheck";

type WorkerCatalog = { id: LibraryId; components: (LintCatalog["components"][number] & { title: string; docsUrl: string })[] };

const loaded = new Map<LibraryId, Promise<{ check: ReturnType<typeof createTypechecker>; catalog: WorkerCatalog }>>();
function load(library: LibraryId) {
  let p = loaded.get(library);
  if (!p) {
    p = fetch(new URL(`${library}/types.json`, self.location.href)).then(async (r) => {
      if (!r.ok) throw new Error(`${library}/types.json: HTTP ${r.status}. Run pnpm preview:build.`);
      const { bundle, catalog } = (await r.json()) as { bundle: TypeBundle; catalog: WorkerCatalog };
      return { check: createTypechecker(ts, bundle), catalog };
    });
    loaded.set(library, p);
  }
  return p;
}

self.onmessage = async (e: MessageEvent<{ id: number; code: string; library?: LibraryId; ux?: boolean; brandImages?: string[] }>) => {
  const { id, code, ux, brandImages } = e.data;
  try {
    const { check, catalog } = await load(isLibraryId(e.data.library) ? e.data.library : "shadcn");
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
    const library = isLibraryId(e.data.library) ? e.data.library : "shadcn";
    self.postMessage({ id, problems: [...lint(code, catalog), ...check(code, brandImages ? { brandDts: brandDts(brandImages) } : {}), ...(ux ? uxLint(code, library) : [])], used, states: statesIn(code), annotated });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
