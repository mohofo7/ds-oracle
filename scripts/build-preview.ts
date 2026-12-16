/**
 * pnpm preview:build: everything the sandboxed preview frame preloads, into public/preview/build/:
 * - runtime.js: React, ReactDOM, lucide-react and every vendored component, as a module registry
 * - theme.js: the library's Tailwind theme and tokens, injected as <style type="text/tailwindcss">
 * - esbuild-wasm (to compile generated TSX in the browser), the Tailwind browser compiler and axe-core
 * - analysis-worker.js + types.json: typecheck and lint generated code in a Web Worker
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { build } from "esbuild";
import type { Catalog } from "../lib/catalog";
import { buildTypeBundle } from "../lib/validate/types-bundle";

const ROOT = process.cwd();
const VENDOR = path.join(ROOT, "vendor/shadcn");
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

async function main() {
  if (!fs.existsSync(path.join(VENDOR, "ui"))) execFileSync("bash", ["scripts/vendor.sh"], { stdio: "inherit" });
  fs.mkdirSync(OUT, { recursive: true });

  const ui = fs.readdirSync(path.join(VENDOR, "ui")).filter((f) => f.endsWith(".tsx")).map((f) => f.replace(/\.tsx$/, ""));
  const entry = path.join(VENDOR, ".preview-entry.ts");
  const map = moduleMap(ui);
  fs.writeFileSync(
    entry,
    Object.values(map).map((src, i) => `import * as m${i} from ${JSON.stringify(src)};`).join("\n") +
      `\n(globalThis as any).__previewModules = {${Object.keys(map).map((k, i) => `${JSON.stringify(k)}: m${i}`).join(", ")}};\n`,
  );

  const t0 = Date.now();
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    minify: true,
    outfile: path.join(OUT, "runtime.js"),
    tsconfig: path.join(VENDOR, "tsconfig.json"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "error",
    // Upstream files carry "use client"; meaningless in a bundle.
    logOverride: { "unsupported-directive": "silent" },
  });
  fs.rmSync(entry);
  if (result.errors.length) process.exit(1);

  fs.writeFileSync(
    path.join(OUT, "theme.js"),
    `(function(){var s=document.createElement("style");s.type="text/tailwindcss";s.textContent=${JSON.stringify(themeCss())};document.head.appendChild(s);})();\n`,
  );
  fs.copyFileSync(path.join(ROOT, "node_modules/esbuild-wasm/lib/browser.min.js"), path.join(OUT, "esbuild.js"));
  fs.copyFileSync(path.join(ROOT, "node_modules/esbuild-wasm/esbuild.wasm"), path.join(OUT, "esbuild.wasm"));
  fs.copyFileSync(path.join(ROOT, "node_modules/@tailwindcss/browser/dist/index.global.js"), path.join(OUT, "tailwind.js"));
  fs.copyFileSync(path.join(ROOT, "node_modules/axe-core/axe.min.js"), path.join(OUT, "axe.js"));

  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/components.json"), "utf8")) as Catalog;
  fs.writeFileSync(
    path.join(OUT, "types.json"),
    JSON.stringify({ bundle: buildTypeBundle(ROOT), catalog: { components: catalog.components.map(({ name, title, importPath, exports, docsUrl }) => ({ name, title, importPath, exports, docsUrl })) } }),
  );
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
  console.log(`preview: ${ui.length} components, runtime.js ${kb("runtime.js")} KB, types.json ${kb("types.json")} KB, worker ${kb("analysis-worker.js")} KB in ${Date.now() - t0} ms`);
}

if (process.argv[1]?.endsWith("build-preview.ts")) main();
