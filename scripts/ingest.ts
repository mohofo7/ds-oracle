/**
 * pnpm ingest [--library shadcn|mantine]: vendor/<library> -> data/<library>/components.json, tokens.json, index.json.
 * Both libraries by default. `--no-embed` writes the catalog and tokens only.
 * Guidelines: also writes data/guidelines/builtin.json and data/guidelines/<carbon|govuk|primer|custom>/{chunks,index}.json.
 * `--guidelines-only` skips the libraries.
 */
import fs from "node:fs";
import path from "node:path";
import { loadEmbedConfig } from "../lib/config";
import { createEmbeddingProvider } from "../lib/providers";
import type { Catalog, ComponentRecord, Tokens, VectorIndex } from "../lib/catalog";
import { assignExamples, embeddingText, findExports, findRadixPrimitive, IMPORT_BASE, orderExports, parseMdx, parseTokens, pickExamples, toTitle } from "../lib/ingest/extract";
import { mantineComponents } from "../lib/ingest/mantine";
import { docgenProps, tsFallbackProps, vendorCompilerOptions } from "../lib/ingest/props";
import ts from "typescript";
import { createTypechecker } from "../lib/validate/typecheck";
import { buildTypeBundle } from "../lib/validate/types-bundle";
import { chunkPage } from "../lib/guidelines/chunk";
import { customChunks, pagesFor, parseBuiltin, type PageFile } from "../lib/guidelines/ingest";
import { CORPUS_IDS, type GuidelineChunk, type GuidelineIndex } from "../lib/guidelines/types";
import { isLibraryId, LIBRARIES, LIBRARY_IDS, type LibraryId } from "../lib/libraries";

const read = (p: string) => fs.readFileSync(p, "utf8");

function shadcn(): { catalog: Catalog; tokens: Tokens } {
  const VENDOR = path.resolve("vendor/shadcn");
  if (!fs.existsSync(path.join(VENDOR, "ui"))) throw new Error("vendor/shadcn is missing. Run pnpm vendor first.");

  const uiFiles = fs.readdirSync(path.join(VENDOR, "ui")).filter((f) => f.endsWith(".tsx")).sort();
  const names = uiFiles.map((f) => f.replace(/\.tsx$/, ""));
  const exampleFiles = assignExamples(names, fs.readdirSync(path.join(VENDOR, "examples")));

  const t0 = Date.now();
  const absFiles = uiFiles.map((f) => path.join(VENDOR, "ui", f));
  const docgen = docgenProps(absFiles, vendorCompilerOptions(VENDOR));
  console.log(`docgen: ${docgen.size}/${uiFiles.length} files in ${Date.now() - t0} ms`);

  // shadcn docs have no search tags (Mantine's do), so common UI words come from a hand-written list.
  const keywords = JSON.parse(read(path.resolve("lib/ingest/shadcn-keywords.json"))) as Record<string, string[]>;
  const components: ComponentRecord[] = names.map((name, i) => {
    const src = read(absFiles[i]);
    const exports = orderExports(name, findExports(src));
    const docPath = path.join(VENDOR, "docs", `${name}.mdx`);
    const doc = fs.existsSync(docPath) ? parseMdx(read(docPath)) : { usage: [] as string[] };
    const fromDocgen = docgen.get(absFiles[i]) ?? {};
    const exported = Object.fromEntries(Object.entries(fromDocgen).filter(([k]) => exports.includes(k)));
    const useTs = Object.keys(exported).length === 0;
    const examples = pickExamples(doc.usage, exampleFiles[name].map((f) => ({ name: f, code: read(path.join(VENDOR, "examples", f)) })));
    return {
      name,
      title: doc.title ?? toTitle(name),
      description: doc.description ?? "",
      keywords: keywords[name],
      importPath: `${IMPORT_BASE}/${name}`,
      exports,
      subComponents: exports.slice(1).filter((e) => /^[A-Z]/.test(e)),
      radixPrimitive: findRadixPrimitive(src),
      props: useTs ? tsFallbackProps(absFiles[i], src, exports) : exported,
      propsSource: useTs ? "ts" : "docgen",
      examples,
      docsUrl: `https://ui.shadcn.com/docs/components/radix/${name}`,
    };
  });

  const fallback = components.filter((c) => c.propsSource === "ts").map((c) => c.name);
  const noDocs = components.filter((c) => !c.description).map((c) => c.name);
  console.log(`shadcn: ${components.length} components (ts fallback: ${fallback.join(", ") || "none"}; no docs: ${noDocs.join(", ") || "none"})`);
  return {
    catalog: { id: "shadcn", library: LIBRARIES.shadcn.title, commit: read(path.join(VENDOR, "COMMIT")).trim(), components },
    tokens: parseTokens(read(path.join(VENDOR, "globals.css"))),
  };
}

async function mantine(): Promise<{ catalog: Catalog; tokens: Tokens }> {
  const VENDOR = path.resolve("vendor/mantine");
  if (!fs.existsSync(path.join(VENDOR, "mdx-core-data.ts"))) throw new Error("vendor/mantine is missing. Run pnpm vendor first.");
  // Keep only demos that typecheck on their own (some use data from other files of the docs app).
  const check = createTypechecker(ts, buildTypeBundle(process.cwd(), "mantine"));
  const components = mantineComponents(process.cwd(), VENDOR, (code) => check(code).length === 0);
  console.log(`mantine: ${components.length} components (${components.filter((c) => !c.examples.length).length} without examples)`);
  // Theme colors (shade 6, the default filled shade) stand in for tokens: generated code uses them by name.
  const { DEFAULT_THEME } = await import("@mantine/core");
  const colors = Object.fromEntries(Object.entries(DEFAULT_THEME.colors).map(([k, v]) => [k, v[6]]));
  return { catalog: { id: "mantine", library: LIBRARIES.mantine.title, commit: read(path.join(VENDOR, "COMMIT")).trim(), components }, tokens: { light: colors, dark: colors } };
}

async function ingest(id: LibraryId, embed: boolean) {
  const DATA = path.resolve("data", id);
  const writeJson = (file: string, v: unknown) => fs.writeFileSync(path.join(DATA, file), JSON.stringify(v, null, 2) + "\n");
  fs.mkdirSync(DATA, { recursive: true });
  const { catalog, tokens } = id === "shadcn" ? shadcn() : await mantine();
  const components = catalog.components;
  writeJson("components.json", catalog);
  writeJson("tokens.json", tokens);
  if (!embed) return;
  const provider = createEmbeddingProvider(loadEmbedConfig());
  const t1 = Date.now();
  const vectors: number[][] = [];
  const texts = components.map(embeddingText);
  for (let i = 0; i < texts.length; i += 32) vectors.push(...(await provider.embed(texts.slice(i, i + 32), "document")));
  const index: VectorIndex = {
    provider: { id: provider.id, dimensions: provider.dimensions },
    items: components.map((c, i) => ({ name: c.name, vector: vectors[i].map((x) => Math.round(x * 1e6) / 1e6) })),
  };
  writeJson("index.json", index);
  console.log(`data/${id}/index.json: ${vectors.length} vectors from ${provider.id} (${provider.dimensions} dims) in ${Date.now() - t1} ms`);
}

function listFiles(dir: string, ext: RegExp): PageFile[] {
  const out: PageFile[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (ext.test(e.name)) out.push({ path: path.relative(dir, full).split(path.sep).join("/"), markdown: read(full) });
    }
  };
  walk(dir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

async function guidelines(embed: boolean) {
  const DATA = path.resolve("data/guidelines");
  const writeJson = (file: string, v: unknown) => {
    fs.mkdirSync(path.dirname(path.join(DATA, file)), { recursive: true });
    fs.writeFileSync(path.join(DATA, file), JSON.stringify(v, null, 2) + "\n");
  };
  const builtin = parseBuiltin(read("guidelines/builtin.md"));
  writeJson("builtin.json", builtin);
  console.log(`guidelines builtin: ${builtin.length} rules`);

  const sources: [string, GuidelineChunk[]][] = [];
  for (const source of CORPUS_IDS) {
    const dir = path.resolve("vendor/guidelines", source);
    if (!fs.existsSync(dir)) { console.log(`guidelines ${source}: vendor/guidelines/${source} is missing, run pnpm vendor (skipped)`); continue; }
    const pages = pagesFor(source, listFiles(dir, /\.mdx?$/));
    sources.push([source, pages.flatMap((p) => chunkPage({ source, ...p }))]);
    console.log(`guidelines ${source}: ${pages.length} pages`);
  }
  const customDir = path.resolve("guidelines/custom");
  const custom = fs.existsSync(customDir) ? customChunks(listFiles(customDir, /\.md$/)) : [];
  if (custom.length) sources.push(["custom", custom]);
  else fs.rmSync(path.join(DATA, "custom"), { recursive: true, force: true }); // deleted custom guidelines must stop being used

  const provider = embed ? createEmbeddingProvider(loadEmbedConfig()) : undefined;
  for (const [source, chunks] of sources) {
    writeJson(`${source}/chunks.json`, chunks);
    console.log(`data/guidelines/${source}/chunks.json: ${chunks.length} chunks`);
    if (!provider) continue;
    const t1 = Date.now();
    const vectors: number[][] = [];
    const texts = chunks.map((c) => `${c.page} — ${c.heading}\n${c.text}`);
    for (let i = 0; i < texts.length; i += 32) vectors.push(...(await provider.embed(texts.slice(i, i + 32), "document")));
    const index: GuidelineIndex = {
      provider: { id: provider.id, dimensions: provider.dimensions },
      items: chunks.map((c, i) => ({ id: c.id, vector: vectors[i].map((x) => Math.round(x * 1e6) / 1e6) })),
    };
    writeJson(`${source}/index.json`, index);
    console.log(`data/guidelines/${source}/index.json: ${vectors.length} vectors from ${provider.id} (${provider.dimensions} dims) in ${Date.now() - t1} ms`);
  }
}

async function main() {
  const embed = !process.argv.includes("--no-embed");
  const i = process.argv.indexOf("--library");
  const only = i > 0 ? process.argv[i + 1] : undefined;
  if (only !== undefined && !isLibraryId(only)) throw new Error(`--library must be one of ${LIBRARY_IDS.join(", ")}`);
  if (!process.argv.includes("--guidelines-only")) for (const id of only ? [only] : LIBRARY_IDS) await ingest(id, embed);
  if (only === undefined) await guidelines(embed);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
