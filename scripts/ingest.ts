/**
 * pnpm ingest: vendor/shadcn -> data/components.json, data/tokens.json, data/index.json.
 * `--no-embed` writes the catalog and tokens only.
 */
import fs from "node:fs";
import path from "node:path";
import { loadEmbedConfig } from "../lib/config";
import { createEmbeddingProvider } from "../lib/providers";
import type { Catalog, ComponentRecord, VectorIndex } from "../lib/catalog";
import { assignExamples, embeddingText, findExports, findRadixPrimitive, IMPORT_BASE, orderExports, parseMdx, parseTokens, pickExamples, toTitle } from "../lib/ingest/extract";
import { docgenProps, tsFallbackProps, vendorCompilerOptions } from "../lib/ingest/props";

const VENDOR = path.resolve("vendor/shadcn");
const DATA = path.resolve("data");
const read = (p: string) => fs.readFileSync(p, "utf8");
const writeJson = (file: string, v: unknown) => fs.writeFileSync(path.join(DATA, file), JSON.stringify(v, null, 2) + "\n");

async function main() {
  if (!fs.existsSync(path.join(VENDOR, "ui"))) throw new Error("vendor/shadcn is missing. Run pnpm vendor first.");
  fs.mkdirSync(DATA, { recursive: true });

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

  const catalog: Catalog = { library: "shadcn/ui", commit: read(path.join(VENDOR, "COMMIT")).trim(), components };
  writeJson("components.json", catalog);
  writeJson("tokens.json", parseTokens(read(path.join(VENDOR, "globals.css"))));
  const fallback = components.filter((c) => c.propsSource === "ts").map((c) => c.name);
  const noDocs = components.filter((c) => !c.description).map((c) => c.name);
  console.log(`components.json: ${components.length} components (ts fallback: ${fallback.join(", ") || "none"}; no docs: ${noDocs.join(", ") || "none"})`);

  if (process.argv.includes("--no-embed")) return;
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
  console.log(`index.json: ${vectors.length} vectors from ${provider.id} (${provider.dimensions} dims) in ${Date.now() - t1} ms`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
