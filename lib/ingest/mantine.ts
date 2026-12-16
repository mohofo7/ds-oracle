import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import type { ComponentRecord, Example, PropInfo } from "../catalog";

/** One entry of Mantine's docs data (apps/mantine.dev/src/mdx/data/mdx-core-data.ts). */
export interface CoreDoc {
  title: string;
  slug: string;
  description?: string;
  package?: string;
  props?: string[];
  source?: string;
  searchTags?: string;
}

/** Read the MDX_CORE_DATA object literal without running it. */
export function parseCoreData(src: string): CoreDoc[] {
  const sf = ts.createSourceFile("data.ts", src, ts.ScriptTarget.ESNext, true);
  const out: CoreDoc[] = [];
  const value = (e: ts.Expression): unknown =>
    ts.isStringLiteralLike(e) ? e.text : ts.isArrayLiteralExpression(e) ? e.elements.map(value) : e.kind === ts.SyntaxKind.TrueKeyword ? true : undefined;
  const visit = (n: ts.Node) => {
    if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer) && ts.isObjectLiteralExpression(n.parent) && ts.isVariableDeclaration(n.parent.parent)) {
      const doc: Record<string, unknown> = {};
      for (const p of n.initializer.properties) if (ts.isPropertyAssignment(p)) doc[p.name.getText(sf)] = value(p.initializer);
      if (typeof doc.title === "string" && typeof doc.slug === "string") out.push(doc as unknown as CoreDoc);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const ALLOWED_IN_EXAMPLES = new Set(["@mantine/core", "@mantine/hooks", "react"]);
const MAX_EXAMPLE_CHARS = 2500;

/**
 * Up to 3 self-contained demos for one component: the code string of each `<Dir>.demo.<name>.tsx`,
 * skipping configurator templates and demos that need other packages, CSS modules or external URLs.
 * Usage first, then shortest. `typechecks` drops demos that use data defined outside the code string.
 */
export function pickMantineExamples(files: { name: string; src: string }[], typechecks: (code: string) => boolean = () => true): Example[] {
  const out: (Example & { rank: number })[] = [];
  for (const f of files) {
    const code = f.src.match(/const code = `([\s\S]*?)`;/)?.[1]?.trim();
    if (!code || code.includes("${") || /\{\{\w*\}\}/.test(code) || code.length > MAX_EXAMPLE_CHARS || /https?:\/\/|\.module\.css|classes\./.test(code)) continue;
    const imports = [...code.matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1]);
    if (!imports.every((i) => ALLOWED_IN_EXAMPLES.has(i)) || !/^function Demo\(/m.test(code)) continue;
    const title = f.name.match(/\.demo\.(\w+)\.tsx$/)?.[1] ?? f.name;
    out.push({ title, code: code.replace(/^function Demo\(/m, "export default function Demo("), rank: title === "usage" ? -1 : code.length });
  }
  return out
    .sort((a, b) => a.rank - b.rank)
    .filter((e) => typechecks(e.code))
    .slice(0, 3)
    .map(({ title, code }) => ({ title, code }));
}

/**
 * Props per exported component from @mantine/core's declarations: the members of `<Name>Props` that the
 * component declares itself (in components/), so inherited style props, Styles API and HTML attributes are left out.
 */
export function mantineProps(root: string, names: string[]): Map<string, PropInfo[]> {
  const entry = path.join(root, ".dso-mantine-props.ts");
  fs.writeFileSync(entry, `export * from "@mantine/core";\n`);
  try {
    const program = ts.createProgram([entry], { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, skipLibCheck: true, types: [], strict: true });
    const checker = program.getTypeChecker();
    const mod = checker.getSymbolAtLocation(program.getSourceFile(entry)!)!;
    const exported = new Map(checker.getExportsOfModule(mod).map((s) => [s.name, s]));
    const out = new Map<string, PropInfo[]>();
    for (const name of names) {
      const sym = exported.get(`${name}Props`);
      if (!sym) continue;
      const target = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
      const type = checker.getDeclaredTypeOfSymbol(target);
      const props: PropInfo[] = [];
      for (const p of type.getProperties()) {
        const decl = p.declarations?.[0];
        if (!decl || !/[\\/]components[\\/]/.test(decl.getSourceFile().fileName) || p.name.startsWith("data-")) continue;
        const t = checker.typeToString(checker.getTypeOfSymbolAtLocation(p, decl), undefined, ts.TypeFormatFlags.NoTruncation);
        const def = ts.getJSDocTags(decl).find((tag) => tag.tagName.text === "default");
        props.push({
          name: p.name,
          type: t.length > 120 ? `${t.slice(0, 117)}...` : t,
          required: !(p.flags & ts.SymbolFlags.Optional),
          ...(typeof def?.comment === "string" && { default: def.comment.trim() }),
        });
      }
      out.set(name, props);
    }
    return out;
  } finally {
    fs.rmSync(entry);
  }
}

/** Catalog records for @mantine/core from the vendored docs data and demos. */
export function mantineComponents(root: string, vendor: string, typechecks?: (code: string) => boolean): ComponentRecord[] {
  const docs = parseCoreData(fs.readFileSync(path.join(vendor, "mdx-core-data.ts"), "utf8")).filter((d) => d.package === "@mantine/core" && d.props?.length && d.source);
  const props = mantineProps(root, docs.flatMap((d) => d.props!));
  const seen = new Set<string>();
  const records: ComponentRecord[] = [];
  for (const d of docs) {
    const name = d.slug.split("/").pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const exports = d.props!.filter((p) => props.has(p));
    if (!exports.length) continue;
    const dir = d.source!.match(/components\/(\w+)\//)?.[1];
    const demoDir = dir && path.join(vendor, "demos", dir);
    const demos = demoDir && fs.existsSync(demoDir)
      ? fs.readdirSync(demoDir).filter((f) => /\.demo\.\w+\.tsx$/.test(f)).map((f) => ({ name: f, src: fs.readFileSync(path.join(demoDir, f), "utf8") }))
      : [];
    records.push({
      name,
      title: d.title,
      description: d.description ?? "",
      keywords: d.searchTags?.split(",").map((s) => s.trim()).filter(Boolean),
      importPath: "@mantine/core",
      exports,
      subComponents: exports.slice(1),
      radixPrimitive: null,
      props: Object.fromEntries(exports.map((e) => [e, props.get(e) ?? []])),
      propsSource: "ts",
      examples: pickMantineExamples(demos, typechecks),
      docsUrl: `https://mantine.dev${d.slug}`,
    });
  }
  return records.sort((a, b) => a.name.localeCompare(b.name));
}
