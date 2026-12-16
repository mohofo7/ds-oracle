/// <reference lib="webworker" />
// Analysis worker: typechecks and lints generated code off the main thread. Built into
// public/preview/build/analysis-worker.js by pnpm preview:build; loads types.json next to it.
// in:  { id, code }   out: { id, problems } | { id, error }
import ts from "typescript";
import { lint, type LintCatalog } from "./lint";
import { createTypechecker, type TypeBundle } from "./typecheck";

const ready = fetch(new URL("types.json", self.location.href)).then(async (r) => {
  const { bundle, catalog } = (await r.json()) as { bundle: TypeBundle; catalog: LintCatalog };
  return { check: createTypechecker(ts, bundle), catalog };
});

self.onmessage = async (e: MessageEvent<{ id: number; code: string }>) => {
  const { id, code } = e.data;
  try {
    const { check, catalog } = await ready;
    self.postMessage({ id, problems: [...lint(code, catalog), ...check(code)] });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
