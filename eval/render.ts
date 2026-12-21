/**
 * pnpm eval:render: renders generated code in the real preview frame (headless Chromium) and counts
 * how many render without compile or runtime errors.
 *   (default)   the code saved by pnpm eval:generation, per chat provider
 *   --examples  each library's own examples that use only allowed imports (a runtime smoke test)
 * Needs pnpm preview:build. Writes eval/results/render.md.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { chromium } from "@playwright/test";
import { parseImports } from "../lib/generate/analyze";
import type { Catalog } from "../lib/catalog";
import { LIBRARIES, type LibraryId } from "../lib/libraries";
import { dataDirOf } from "../lib/retrieve";
import { normalizeImports } from "../lib/ingest/extract";
import { PREVIEW_CSP } from "../lib/preview-csp";
import type { GenerationRun } from "./metrics";
import type { FrameBrand } from "../lib/brand/frame";

const PUBLIC = path.resolve("public");
const RESULTS = path.resolve("eval/results");
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css" };

// Top-level here, so the frame's parent is itself: post to ourselves and wait for the answer.
const RENDER_ONCE = `window.__renderOnce = (id, code) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve({ ok: false, phase: "timeout", message: "no result in 15 s" }), 15000);
  const on = (e) => {
    if (!e.data || e.data.id !== id || (e.data.type !== "rendered" && e.data.type !== "error")) return;
    window.removeEventListener("message", on);
    clearTimeout(timer);
    resolve(e.data.type === "rendered" ? { ok: true, violations: e.data.violations } : { ok: false, phase: e.data.phase, message: e.data.message });
  };
  window.addEventListener("message", on);
  window.postMessage({ type: "render", id, code }, "*");
})`;

export interface AxeViolation { id: string; impact: string | null; help: string; targets: string[] }
export interface RenderResult { id: string; ok: boolean; phase?: string; message?: string; violations?: AxeViolation[] }

/** Static server for public/, enough for the frame and its assets. */
function serve(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const file = path.join(PUBLIC, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
      ...(/frame[\w-]*\.html$/.test(file) && { "content-security-policy": PREVIEW_CSP }),
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** A headless browser on the library's real preview frame, kept open across renders. */
export async function createRenderer(library: LibraryId = "shadcn") {
  if (!fs.existsSync(path.join(PUBLIC, `preview/build/${library}/runtime.js`))) throw new Error("Run pnpm preview:build first.");
  const server = await serve();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/preview/${LIBRARIES[library].frame}`);
  // A string, not a function: tsx's keepNames helpers don't exist in the page.
  await page.evaluate(RENDER_ONCE);
  let id = 0;
  return {
    async render(code: string): Promise<Omit<RenderResult, "id">> {
      id += 1;
      return (await page.evaluate(`window.__renderOnce(${id}, ${JSON.stringify(code)})`)) as Omit<RenderResult, "id">;
    },
    /** Apply a brand kit (theme and @/brand assets) to later renders, or null for the library's default look. */
    async setBrand(brand: FrameBrand | null) {
      await page.evaluate(`window.postMessage({ type: "brand", brand: ${JSON.stringify(brand)} }, "*")`);
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}

export async function renderAll(items: { id: string; code: string }[], library: LibraryId = "shadcn"): Promise<RenderResult[]> {
  const renderer = await createRenderer(library);
  try {
    const out: RenderResult[] = [];
    for (const item of items) {
      const r = await renderer.render(item.code);
      out.push({ id: item.id, ...r });
      const axe = r.violations?.length ? `  axe: ${r.violations.map((v) => `${v.id}(${v.impact})`).join(", ")}` : "";
      console.log(`${r.ok ? "OK  " : "FAIL"}  ${item.id}${r.ok ? axe : `  ${r.phase}: ${r.message?.split("\n")[0].slice(0, 140)}`}`);
    }
    return out;
  } finally {
    await renderer.close();
  }
}

async function main() {
  const sections: string[] = [];
  if (process.argv.includes("--examples")) {
    const dir = path.resolve("vendor/shadcn/examples");
    const allowed = (s: string) => LIBRARIES.shadcn.extraImports.includes(s) || s.startsWith("@/components/ui/");
    const items = fs.readdirSync(dir).sort()
      .map((f) => ({ id: f.replace(/\.tsx$/, ""), code: normalizeImports(fs.readFileSync(path.join(dir, f), "utf8")) }))
      .filter((x) => /export\s+default/.test(x.code) && parseImports(x.code).every((i) => allowed(i.source)));
    sections.push(table("shadcn/ui examples", await renderAll(items, "shadcn")));
    // Mantine: the demos ingest kept (self-contained, default-exported).
    const mantine = JSON.parse(fs.readFileSync(path.join(dataDirOf("mantine"), "components.json"), "utf8")) as Catalog;
    const demos = mantine.components.flatMap((c) => c.examples.map((e) => ({ id: `${c.name}/${e.title}`, code: e.code })));
    sections.push(table("Mantine demos", await renderAll(demos, "mantine")));
  } else {
    const files = fs.existsSync(RESULTS) ? fs.readdirSync(RESULTS).filter((f) => /^generation-.*\.json$/.test(f)).sort() : [];
    if (!files.length) throw new Error("No eval/results/generation-*.json. Run pnpm eval:generation first.");
    for (const f of files) {
      const run = JSON.parse(fs.readFileSync(path.join(RESULTS, f), "utf8")) as GenerationRun;
      console.log(`\n${run.provider}`);
      const res = await renderAll(run.perQuery.filter((q) => q.ok).map((q) => ({ id: q.id, code: q.code })), run.library ?? "shadcn");
      const failedGen = run.perQuery.filter((q) => !q.ok).map((q) => ({ id: q.id, ok: false, phase: "generation", message: q.error }));
      sections.push(table(`${run.library ?? "shadcn"}, \`${run.provider}\``, [...res, ...failedGen]));
    }
  }
  fs.mkdirSync(RESULTS, { recursive: true });
  const out = path.join(RESULTS, process.argv.includes("--examples") ? "render-examples.md" : "render.md");
  fs.writeFileSync(out, `# Render eval\n\n${sections.join("\n\n")}\n`);
  console.log(`\nWrote ${path.relative(process.cwd(), out)}`);
}

function table(label: string, res: RenderResult[]): string {
  const ok = res.filter((r) => r.ok).length;
  const fails = res.filter((r) => !r.ok).map((r) => `| ${r.id} | ${r.phase} | ${(r.message ?? "").split("\n")[0].replace(/\|/g, "\\|").slice(0, 160)} |`);
  console.log(`${label}: ${ok}/${res.length} rendered`);
  return [`## ${label}: ${ok}/${res.length} rendered`, ...(fails.length ? ["", "| Item | Phase | Error |", "|---|---|---|", ...fails] : [])].join("\n");
}

if (process.argv[1]?.endsWith("render.ts")) main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
