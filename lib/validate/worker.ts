/// <reference lib="webworker" />
// Analysis worker: typechecks and lints generated code off the main thread, lists the library
// components it uses, and makes the annotated copy the preview renders (for click-to-edit).
// Built into public/preview/build/analysis-worker.js by pnpm preview:build; loads <library>/types.json next to it.
// in:  { id, code, library, ux?, brandImages?, system? }   out: { id, problems, used, states, annotated } | { id, error }
// in:  { id, type: "system", system }   out: { id, info }   (an uploaded component library, see lib/system/read.ts)
import ts from "typescript";
import { brandDts } from "../brand/module";
import { analyzeImports } from "../generate/analyze";
import { statesIn } from "../generate/states";
import type { Catalog } from "../catalog";
import { isLibraryId, type LibraryId } from "../libraries";
import { readSystem } from "../system/read";
import type { System, SystemInfo } from "../system/system";
import { annotateLines } from "./annotate";
import { lint, type LintCatalog } from "./lint";
import { uxLint } from "./ux-lint";
import { createTypechecker, type TypeBundle } from "./typecheck";

type WorkerCatalog = { id: LibraryId; components: (LintCatalog["components"][number] & { title: string; docsUrl: string })[]; colors?: string[] };
interface Loaded { check: ReturnType<typeof createTypechecker>; catalog: WorkerCatalog; bundle: TypeBundle }

const loaded = new Map<LibraryId, Promise<Loaded>>();
function load(library: LibraryId) {
  let p = loaded.get(library);
  if (!p) {
    p = fetch(new URL(`${library}/types.json`, self.location.href)).then(async (r) => {
      if (!r.ok) throw new Error(`${library}/types.json: HTTP ${r.status}. Run pnpm preview:build.`);
      const { bundle, catalog } = (await r.json()) as { bundle: TypeBundle; catalog: WorkerCatalog };
      return { check: createTypechecker(ts, bundle), catalog, bundle };
    });
    loaded.set(library, p);
  }
  return p;
}

// The last uploaded library; reading one takes a few seconds.
let uploaded: { id: string; loaded: Promise<Loaded & { info: SystemInfo }> } | undefined;
function loadSystem(system: System) {
  if (uploaded?.id !== system.id) {
    const loaded = load("shadcn").then(({ bundle }) => {
      const { bundle: own, ...info } = readSystem(ts, system, bundle);
      return { check: createTypechecker(ts, own), catalog: { id: "shadcn" as const, components: info.summary.components.map((c) => ({ ...c, docsUrl: "" })), colors: info.summary.colors }, bundle: own, info };
    });
    uploaded = { id: system.id, loaded };
  }
  return uploaded.loaded;
}

type Request = { id: number; code: string; library?: LibraryId; ux?: boolean; brandImages?: string[]; system?: System; type?: undefined } | { id: number; type: "system"; system: System };

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id } = e.data;
  try {
    if (e.data.type === "system") return self.postMessage({ id, info: (await loadSystem(e.data.system)).info });
    const { code, ux, brandImages, system } = e.data;
    const { check, catalog } = await (system ? loadSystem(system) : load(isLibraryId(e.data.library) ? e.data.library : "shadcn"));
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
    self.postMessage({ id, problems: [...lint(code, catalog), ...check(code, brandImages ? { brandDts: brandDts(brandImages) } : {}), ...(ux ? uxLint(code, catalog.id) : [])], used, states: statesIn(code), annotated });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
