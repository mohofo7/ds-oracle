/**
 * pnpm ingest [--library shadcn|mantine]: vendor/<library> -> data/<library>/components.json, tokens.json, index.json.
 * Both libraries by default. `--no-embed` writes the catalog and tokens only.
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

async function main() {
  const i = process.argv.indexOf("--library");
  const only = i > 0 ? process.argv[i + 1] : undefined;
  if (only !== undefined && !isLibraryId(only)) throw new Error(`--library must be one of ${LIBRARY_IDS.join(", ")}`);
  for (const id of only ? [only] : LIBRARY_IDS) await ingest(id, !process.argv.includes("--no-embed"));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
