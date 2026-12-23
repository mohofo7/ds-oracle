import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { vendorCompilerOptions } from "../ingest/props";
import { BRAND_DTS_PATH, BRAND_MODULE, brandDts } from "../brand/module";
import { LIBRARIES, type LibraryId } from "../libraries";
import { PACKAGES_FILE, SYSTEM_PACKAGES } from "../system/packages";
import { USER_FILE, type TypeBundle } from "./typecheck";

const LIBS = ["lib.es2020.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"];

/**
 * Collect every declaration file generated code can reach (for shadcn/ui, .d.ts emitted from the vendored
 * components; for Mantine, the package's own), with module resolutions precomputed, so the checker needs
 * no file system or resolver.
 */
export function buildTypeBundle(root: string, id: LibraryId = "shadcn"): TypeBundle {
  const vendor = path.join(root, "vendor/shadcn");
  const uiDir = path.join(vendor, "ui");
  const names = id === "shadcn" ? fs.readdirSync(uiDir).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, "")) : [];
  const extra = LIBRARIES[id].extraImports;
  // Mantine: one entry file that imports what generated code may import, resolved from the project root.
  const entry = path.join(root, ".dso-types-entry.ts");
  const options: ts.CompilerOptions =
    id === "shadcn"
      ? { ...vendorCompilerOptions(vendor), declaration: true, emitDeclarationOnly: true, types: [], lib: LIBS, skipLibCheck: true, noEmit: false }
      : { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, types: [], lib: LIBS, skipLibCheck: true, noEmit: true };
  if (id === "mantine") fs.writeFileSync(entry, ["@mantine/core", ...extra.filter((e) => e !== "lucide-react"), "react/jsx-runtime"].map((m) => `import "${m}";`).join("\n"));
  // Declarations of packages that shadcn's own components don't reach, such as react-dom.
  const packageTypes = SYSTEM_PACKAGES.filter((s) => s !== "lucide-react").flatMap((s) => ts.resolveModuleName(s, path.join(vendor, "x.ts"), options, ts.sys).resolvedModule?.resolvedFileName ?? []);
  let program: ts.Program;
  try {
    program = ts.createProgram(id === "shadcn" ? [...names.map((n) => path.join(uiDir, `${n}.tsx`)), ...packageTypes] : [entry], options);
  } finally {
    if (id === "mantine") fs.rmSync(entry);
  }

  // Real path to virtual path: /node_modules/<pkg>/..., /ui/<name>.d.ts, /ts-lib/<lib>.
  // Compare with forward slashes: on Windows the compiler reports C:/... while path.join gives C:\...
  const posix = (p: string) => p.replace(/\\/g, "/");
  const libDir = posix(path.dirname(ts.getDefaultLibFilePath(options)));
  const uiDirPosix = posix(uiDir);
  const virt = (fileName: string): string | undefined => {
    const real = posix(fileName);
    if (real.startsWith(libDir)) return `/ts-lib/${path.basename(real)}`;
    if (real.startsWith(uiDirPosix)) return `/ui/${path.basename(real).replace(/\.tsx$/, ".d.ts")}`;
    const m = real.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(.+)$/);
    return m ? `/node_modules/${m[1]}` : undefined;
  };

  const files: Record<string, string> = {};
  if (id === "shadcn") {
    program.emit(undefined, (file, text) => {
      files[`/ui/${path.basename(file)}`] = text;
    });
  }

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
  const from = id === "shadcn" ? vendor : root;
  resolveFrom(path.join(from, "x.ts"), lucide, files[lucide]);
  // Kit-less default; the checker swaps in the kit's image names per call.
  files[BRAND_DTS_PATH] = brandDts([]);
  resolveFrom(path.join(from, "x.ts"), BRAND_DTS_PATH, files[BRAND_DTS_PATH]);
  resolutions[`${USER_FILE}|${BRAND_MODULE}`] = BRAND_DTS_PATH;

  // What generated code may import.
  for (const spec of [...extra, "react/jsx-runtime", ...(id === "mantine" ? ["@mantine/core"] : [])]) {
    resolveFrom(path.join(from, "Generated.tsx"), USER_FILE, `import "${spec}";`);
  }
  for (const n of names) resolutions[`${USER_FILE}|@/components/ui/${n}`] = `/ui/${n}.d.ts`;

  // What uploaded components may import (lib/system): the packages, and the parts of Radix and Base UI by their own specifiers.
  if (id === "shadcn") {
    const load = (specifiers: string[], real: string) => resolveFrom(real, PACKAGES_FILE, specifiers.map((s) => `import "${s}";`).join("\n"));
    load(SYSTEM_PACKAGES, path.join(vendor, "x.ts"));
    const radix = fs.realpathSync(path.join(root, "node_modules/radix-ui/dist/index.d.ts"));
    load([...fs.readFileSync(radix, "utf8").matchAll(/export \* as [A-Z]\w* from '(@radix-ui\/[^']+)'/g)].map((m) => m[1]), radix);
    const base = fs.readFileSync(path.join(root, "node_modules/@base-ui/react/index.d.ts"), "utf8");
    load([...base.matchAll(/from "\.\/([a-z-]+)\/index\.js"/g)].map((m) => `@base-ui/react/${m[1]}`), path.join(vendor, "x.ts"));
    // Only offer packages whose declarations made it into the bundle.
    for (const [k, file] of Object.entries(resolutions)) if (k.startsWith(`${PACKAGES_FILE}|`) && !(file in files)) throw new Error(`${k.split("|")[1]}: ${file} is not in the type bundle.`);
  }

  return { files, resolutions, typeRefs, libDir: "/ts-lib", libs: LIBS };
}
