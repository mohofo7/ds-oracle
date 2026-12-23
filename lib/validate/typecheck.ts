import type * as TS from "typescript";
import { BRAND_DTS_PATH } from "../brand/module";
import type { Problem } from "./problems";

/**
 * Everything needed to typecheck generated code without a file system: the library's emitted .d.ts,
 * the .d.ts they depend on (React, Radix, ...), TS's lib files, and a precomputed module resolution
 * table. Built by scripts/build-preview.ts; used in the browser Web Worker and in the node eval.
 */
export interface TypeBundle {
  files: Record<string, string>;
  /** `${containingFile}|${specifier}` to resolved file. */
  resolutions: Record<string, string>;
  /** Type reference directives, same keying. */
  typeRefs: Record<string, string>;
  libDir: string;
  libs: string[];
}

export const USER_FILE = "/app/Generated.tsx";

/**
 * A compiler host that reads only from the bundle. Parsed files are cached, so one host can serve many programs.
 * `overlay` holds files that aren't in the bundle or replace one of its files; clear their cache entry when they change.
 */
export function createBundleHost(ts: typeof TS, bundle: TypeBundle, overlay: (fileName: string) => string | undefined = () => undefined) {
  const options: TS.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: bundle.libs,
    types: [],
    esModuleInterop: true,
    noUnusedLocals: false,
  };
  const cache = new Map<string, TS.SourceFile>();
  const read = (f: string) => overlay(f) ?? bundle.files[f];
  // Libraries come as declarations; uploaded components as source.
  const moduleOf = (file: string): TS.ResolvedModuleFull =>
    file.endsWith(".d.ts") || !/\.tsx?$/.test(file)
      ? { resolvedFileName: file, extension: ts.Extension.Dts, isExternalLibraryImport: true }
      : { resolvedFileName: file, extension: file.endsWith(".tsx") ? ts.Extension.Tsx : ts.Extension.Ts };

  const host: TS.CompilerHost = {
    getSourceFile(fileName, languageVersion) {
      let sf = cache.get(fileName);
      const text = read(fileName);
      if (!sf && text !== undefined) cache.set(fileName, (sf = ts.createSourceFile(fileName, text, languageVersion, true)));
      return sf;
    },
    getDefaultLibFileName: () => `${bundle.libDir}/lib.d.ts`,
    getDefaultLibLocation: () => bundle.libDir,
    writeFile: () => {},
    getCurrentDirectory: () => "/",
    getDirectories: () => [],
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (f) => read(f) !== undefined,
    readFile: read,
    resolveModuleNameLiterals(literals, containingFile) {
      return literals.map((lit) => {
        const file = bundle.resolutions[`${containingFile}|${lit.text}`];
        return { resolvedModule: file ? moduleOf(file) : undefined };
      });
    },
    resolveTypeReferenceDirectiveReferences(refs, containingFile) {
      return refs.map((ref) => {
        const name = typeof ref === "string" ? ref : ref.fileName.toLowerCase();
        const file = bundle.typeRefs[`${containingFile}|${name}`];
        return { resolvedTypeReferenceDirective: file ? { primary: true, resolvedFileName: file, isExternalLibraryImport: true } : undefined };
      });
    },
  };
  return { host, options, cache };
}

/** Returns a checker that reuses parsed lib files across calls (the first call is the slow one). */
export function createTypechecker(ts: typeof TS, bundle: TypeBundle) {
  let userCode = "";
  let brand = bundle.files[BRAND_DTS_PATH];
  let old: TS.Program | undefined;
  const { host, options, cache } = createBundleHost(ts, bundle, (f) => (f === USER_FILE ? userCode : f === BRAND_DTS_PATH ? brand : undefined));

  /** `brandDts`: declarations for `@/brand` from the current kit (default: the bundle's kit-less ones). */
  return function typecheck(code: string, opts: { brandDts?: string } = {}): Problem[] {
    userCode = code;
    cache.delete(USER_FILE);
    const nextBrand = opts.brandDts ?? bundle.files[BRAND_DTS_PATH];
    if (nextBrand !== brand) {
      brand = nextBrand;
      cache.delete(BRAND_DTS_PATH);
    }
    const program = ts.createProgram({ rootNames: [USER_FILE], options, host, oldProgram: old });
    old = program;
    const sf = program.getSourceFile(USER_FILE)!;
    const diags = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
    return diags.map((d) => ({
      source: "typecheck" as const,
      line: d.start !== undefined ? sf.getLineAndCharacterOfPosition(d.start).line + 1 : undefined,
      message: `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`,
    }));
  };
}
