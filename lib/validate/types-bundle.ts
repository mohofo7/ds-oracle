import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { vendorCompilerOptions } from "../ingest/props";
import { EXTRA_ALLOWED_IMPORTS } from "../generate/analyze";
import { USER_FILE, type TypeBundle } from "./typecheck";

const LIBS = ["lib.es2020.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"];

/**
 * Emit .d.ts for the vendored components and collect every declaration file they and React need,
 * with module resolutions precomputed, so the checker needs no file system or resolver.
 */
export function buildTypeBundle(root: string): TypeBundle {
  const vendor = path.join(root, "vendor/shadcn");
  const uiDir = path.join(vendor, "ui");
  const names = fs.readdirSync(uiDir).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, ""));
  const options: ts.CompilerOptions = { ...vendorCompilerOptions(vendor), declaration: true, emitDeclarationOnly: true, types: [], lib: LIBS, skipLibCheck: true, noEmit: false };
  const program = ts.createProgram(names.map((n) => path.join(uiDir, `${n}.tsx`)), options);

  // Real path to virtual path: /node_modules/<pkg>/..., /ui/<name>.d.ts, /ts-lib/<lib>.
  const libDir = path.dirname(ts.getDefaultLibFilePath(options));
  const virt = (real: string): string | undefined => {
    if (real.startsWith(libDir)) return `/ts-lib/${path.basename(real)}`;
    if (real.startsWith(uiDir)) return `/ui/${path.basename(real).replace(/\.tsx$/, ".d.ts")}`;
    const m = real.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(.+)$/);
    return m ? `/node_modules/${m[1]}` : undefined;
  };

  const files: Record<string, string> = {};
  program.emit(undefined, (file, text) => {
    files[`/ui/${path.basename(file)}`] = text;
  });

  const resolutions: Record<string, string> = {};
  const typeRefs: Record<string, string> = {};
  const lucide = "/node_modules/lucide-react/stub.d.ts";
  const resolveFrom = (realContaining: string, virtContaining: string, text: string) => {
    const info = ts.preProcessFile(text, true, true);
    for (const imp of info.importedFiles) {
      if (imp.fileName === "lucide-react") {
        resolutions[`${virtContaining}|lucide-react`] = lucide;
        continue;
      }
      const r = ts.resolveModuleName(imp.fileName, realContaining, options, ts.sys).resolvedModule;
      const v = r && virt(r.resolvedFileName.replace(/\.tsx$/, ".d.ts").replace(/\.ts$/, ".d.ts").replace(/\.d\.d\.ts$/, ".d.ts"));
      if (v) resolutions[`${virtContaining}|${imp.fileName}`] = v;
    }
    for (const ref of info.typeReferenceDirectives) {
      const r = ts.resolveTypeReferenceDirective(ref.fileName, realContaining, options, ts.sys).resolvedTypeReferenceDirective;
      const v = r?.resolvedFileName && virt(r.resolvedFileName);
      if (v) typeRefs[`${virtContaining}|${ref.fileName.toLowerCase()}`] = v;
    }
  };

  for (const sf of program.getSourceFiles()) {
    const v = virt(sf.fileName);
    if (!v || /lucide-react/.test(v) || /@types\/node\//.test(v)) continue;
    if (sf.isDeclarationFile) files[v] = sf.text;
    // Emitted ui .d.ts: resolve their imports as if from the original .tsx.
    const text = sf.isDeclarationFile ? sf.text : files[v];
    if (text !== undefined) resolveFrom(sf.fileName, v, text);
  }

  // A small stand-in for lucide-react's 2 MB of declarations: every icon is a LucideIcon.
  const lucideDts = fs.readFileSync(path.join(root, "node_modules/lucide-react/dist/lucide-react.d.ts"), "utf8");
  const icons = [...new Set([...(lucideDts.match(/export \{([^}]*)\};\s*$/)?.[1] ?? "").matchAll(/(?:as\s+)?(\w+)\s*(?:,|$)/g)].map((m) => m[1]))]
    .filter((n) => /^[A-Z]/.test(n));
  files[lucide] = `import * as React from "react";
export interface LucideProps extends React.SVGProps<SVGSVGElement> { size?: string | number; absoluteStrokeWidth?: boolean }
export type LucideIcon = React.ForwardRefExoticComponent<Omit<LucideProps, "ref"> & React.RefAttributes<SVGSVGElement>>;
${icons.map((n) => `export declare const ${n}: LucideIcon;`).join("\n")}
`;
  resolveFrom(path.join(vendor, "x.ts"), lucide, files[lucide]);

  // What generated code may import.
  const fromVendor = path.join(vendor, "Generated.tsx");
  for (const spec of [...EXTRA_ALLOWED_IMPORTS, "react/jsx-runtime"]) {
    resolveFrom(fromVendor, USER_FILE, `import "${spec}";`);
  }
  for (const n of names) resolutions[`${USER_FILE}|@/components/ui/${n}`] = `/ui/${n}.d.ts`;

  return { files, resolutions, typeRefs, libDir: "/ts-lib", libs: LIBS };
}
