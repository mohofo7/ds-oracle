/**
 * pnpm preview:build: everything the sandboxed preview frames preload, into public/preview/build/:
 * - <library>/runtime.js: React, ReactDOM, lucide-react and the library's components, as a module registry
 * - system/runtime.js: the same without shadcn's components, plus every package uploaded components may import
 * - shadcn/theme.js: the Tailwind theme and tokens, injected as <style type="text/tailwindcss">;
 *   mantine/styles.css: Mantine's stylesheet
 * - esbuild-wasm (to compile generated TSX in the browser), the Tailwind browser compiler and axe-core
 * - analysis-worker.js + <library>/types.json: typecheck and lint generated code in a Web Worker
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import type { Catalog } from "../lib/catalog";
import { LIBRARY_IDS, type LibraryId } from "../lib/libraries";
import { SYSTEM_PACKAGES } from "../lib/system/packages";
import { buildTypeBundle } from "../lib/validate/types-bundle";

const ROOT = process.cwd();
const VENDOR = path.join(ROOT, "vendor/shadcn");
const MANTINE_MODULES = ["react", "react/jsx-runtime", "react-dom", "react-dom/client", "lucide-react", "@mantine/core", "@mantine/hooks"];
const OUT = path.join(ROOT, "public/preview/build");

/** Modules generated code may import, mapped to their source. */
export function moduleMap(uiNames: string[]): Record<string, string> {
  return {
    react: "react",
    "react/jsx-runtime": "react/jsx-runtime",
    "react-dom": "react-dom",
    "react-dom/client": "react-dom/client",
    "lucide-react": "lucide-react",
    sonner: "sonner",
    ...Object.fromEntries(uiNames.map((n) => [`@/components/ui/${n}`, `./ui/${n}`])),
  };
}

function themeCss(): string {
  const css = fs.readFileSync(path.join(VENDOR, "globals.css"), "utf8");
  const theme = css.match(/@theme inline \{[\s\S]*?\n\}/)?.[0] ?? "";
  const block = (sel: string) => css.match(new RegExp(`\\n${sel.replace(".", "\\.")} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
  const animate = fs.readFileSync(path.join(ROOT, "node_modules/tw-animate-css/dist/tw-animate.css"), "utf8");
  return [
    "@custom-variant dark (&:is(.dark *));",
    // Font variables point at themselves upstream (set by next/font); use system fonts here.
    theme.replace(/^\s*--font-(sans|heading|mono): var\(--font-\w+\);\n/gm, ""),
    block(":root"),
    block(".dark"),
    "@layer base { * { @apply border-border outline-ring/50; } body { @apply bg-background text-foreground font-sans antialiased; } }",
    animate,
  ].join("\n");
}

/** Bundle a module registry (specifier to module) into <out>/runtime.js. */
async function runtime(map: Record<string, string>, entryDir: string, out: string, tsconfig?: string) {
  const entry = path.join(entryDir, ".preview-entry.ts");
  fs.writeFileSync(
    entry,
    Object.values(map).map((src, i) => `import * as m${i} from ${JSON.stringify(src)};`).join("\n") +
      `\n(globalThis as any).__previewModules = {${Object.keys(map).map((k, i) => `${JSON.stringify(k)}: m${i}`).join(", ")}};\n`,
  );

  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    minify: true,
    outfile: path.join(out, "runtime.js"),
    tsconfig,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
    // Upstream files carry "use client"; meaningless in a bundle.
    logOverride: { "unsupported-directive": "silent" },
  });
  fs.rmSync(entry);
  if (result.errors.length) process.exit(1);
}

const catalogOf = (id: LibraryId) => JSON.parse(fs.readFileSync(path.join(ROOT, "data", id, "components.json"), "utf8")) as Catalog;

async function main() {
  if (!fs.existsSync(path.join(VENDOR, "ui"))) execFileSync("bash", ["scripts/vendor.sh"], { stdio: "inherit" });
  for (const id of LIBRARY_IDS) fs.mkdirSync(path.join(OUT, id), { recursive: true });
  const t0 = Date.now();

  const ui = fs.readdirSync(path.join(VENDOR, "ui")).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, ""));
  await runtime(moduleMap(ui), VENDOR, path.join(OUT, "shadcn"), path.join(VENDOR, "tsconfig.json"));
  // For uploaded components: the packages they may import, without shadcn's own components.
  fs.mkdirSync(path.join(OUT, "system"), { recursive: true });
  await runtime(Object.fromEntries([...SYSTEM_PACKAGES, "react-dom/client"].map((m) => [m, m])), VENDOR, path.join(OUT, "system"), path.join(VENDOR, "tsconfig.json"));
  await runtime(Object.fromEntries(MANTINE_MODULES.map((m) => [m, m])), ROOT, path.join(OUT, "mantine"));
  fs.copyFileSync(path.join(ROOT, "node_modules/@mantine/core/styles.css"), path.join(OUT, "mantine/styles.css"));

  fs.writeFileSync(
    path.join(OUT, "shadcn/theme.js"),
    `(function(){var s=document.createElement("style");s.type="text/tailwindcss";s.textContent=${JSON.stringify(themeCss())};document.head.appendChild(s);})();\n`,
  );
  fs.copyFileSync(path.join(ROOT, "node_modules/esbuild-wasm/lib/browser.min.js"), path.join(OUT, "esbuild.js"));
  fs.copyFileSync(path.join(ROOT, "node_modules/esbuild-wasm/esbuild.wasm"), path.join(OUT, "esbuild.wasm"));
  fs.copyFileSync(path.join(ROOT, "node_modules/@tailwindcss/browser/dist/index.global.js"), path.join(OUT, "tailwind.js"));
  fs.copyFileSync(path.join(ROOT, "node_modules/axe-core/axe.min.js"), path.join(OUT, "axe.js"));

  for (const id of LIBRARY_IDS) {
    const catalog = catalogOf(id);
    fs.writeFileSync(
      path.join(OUT, id, "types.json"),
      JSON.stringify({ bundle: buildTypeBundle(ROOT, id), catalog: { id, components: catalog.components.map(({ name, title, importPath, exports, docsUrl }) => ({ name, title, importPath, exports, docsUrl })) } }),
    );
  }
  await build({
    entryPoints: [path.join(ROOT, "lib/validate/worker.ts")],
    bundle: true,
    format: "iife",
    minify: true,
    platform: "browser",
    outfile: path.join(OUT, "analysis-worker.js"),
    // TypeScript references Node modules only on code paths a worker never takes.
    external: ["fs", "path", "os", "crypto", "inspector", "perf_hooks", "source-map-support", "module", "worker_threads", "buffer"],
    logLevel: "error",
  });
  const kb = (f: string) => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);
  for (const id of LIBRARY_IDS) console.log(`preview ${id}: ${catalogOf(id).components.length} components, runtime.js ${kb(`${id}/runtime.js`)} KB, types.json ${kb(`${id}/types.json`)} KB`);
  console.log(`preview system: runtime.js ${kb("system/runtime.js")} KB`);
  console.log(`analysis worker ${kb("analysis-worker.js")} KB; all in ${Date.now() - t0} ms`);
}

if (process.argv[1]?.endsWith("build-preview.ts")) main();
