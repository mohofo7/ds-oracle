import ts from "typescript";
import type { Catalog } from "../catalog";
import { analyzeImports, extraImports } from "../generate/analyze";
import type { Problem } from "./problems";

/** Only the parts of the catalog the linter needs (small enough to ship to the worker). */
export type LintCatalog = Pick<Catalog, "id"> & { components: Pick<Catalog["components"][number], "name" | "importPath" | "exports">[];
  /** Color names of an uploaded library: they may look like palette colors ("blue-500"). */
  colors?: string[];
};

const PALETTE = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const RAW_COLOR: [RegExp, string][] = [
  [/#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/, "hex color"],
  [/\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/, "raw color function"],
  [new RegExp(`\\b[a-z-]+-(?:${PALETTE})-\\d{2,3}\\b`), "Tailwind palette color"],
];

type Replacement = [catalogName: string, component: string];
/** Intrinsic element (or input type) to the library component that should be used instead, per library. */
const REPLACEMENTS: Record<"shadcn" | "mantine", Record<string, Replacement>> = {
  shadcn: {
    button: ["button", "Button"],
    textarea: ["textarea", "Textarea"],
    label: ["label", "Label"],
    select: ["native-select", "NativeSelect (or Select)"],
    table: ["table", "Table"],
    hr: ["separator", "Separator"],
    progress: ["progress", "Progress"],
    dialog: ["dialog", "Dialog"],
    kbd: ["kbd", "Kbd"],
    "input:text": ["input", "Input"],
    "input:checkbox": ["checkbox", "Checkbox"],
    "input:radio": ["radio-group", "RadioGroup"],
    "input:range": ["slider", "Slider"],
  },
  mantine: {
    button: ["button", "Button"],
    textarea: ["textarea", "Textarea"],
    select: ["native-select", "NativeSelect (or Select)"],
    table: ["table", "Table"],
    hr: ["divider", "Divider"],
    progress: ["progress", "Progress"],
    dialog: ["modal", "Modal"],
    kbd: ["kbd", "Kbd"],
    "input:text": ["text-input", "TextInput"],
    "input:checkbox": ["checkbox", "Checkbox"],
    "input:radio": ["radio", "Radio"],
    "input:range": ["slider", "Slider"],
  },
};
const COLOR_HINT = {
  shadcn: "Use a design token class (bg-primary, text-muted-foreground, border-border, ...).",
  mantine: 'Use a theme color by name (color="blue", c="dimmed", bg="gray.1").',
};

/**
 * Lint rules for generated code: colors only from tokens, library components instead of bare HTML
 * where one exists, and only imports that exist.
 */
export function lint(code: string, catalog: LintCatalog): Problem[] {
  const sf = ts.createSourceFile("gen.tsx", code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const lib = catalog.id ?? "shadcn";
  const byName = new Map(catalog.components.map((c) => [c.name, c]));
  const out: Problem[] = [];
  const at = (node: ts.Node, message: string) => out.push({ source: "lint", line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, message });

  const visit = (node: ts.Node) => {
    // Strings and template parts, not JSX text (where "#123" is content) or import paths.
    const isText = ts.isStringLiteralLike(node) || ts.isTemplateMiddle(node) || ts.isTemplateHead(node) || ts.isTemplateTail(node);
    if (isText && !ts.isImportDeclaration(node.parent)) {
      for (const [re, what] of RAW_COLOR) {
        const m = [...node.text.matchAll(new RegExp(re, "g"))].find((x) => !catalog.colors?.some((c) => x[0].endsWith(`-${c}`)));
        if (m) at(node, `no-raw-color: "${m[0]}" is a ${what}. ${COLOR_HINT[lib]}`);
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      let key = tag;
      if (tag === "input") {
        const type = node.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === "type");
        const value = type?.initializer && ts.isStringLiteral(type.initializer) ? type.initializer.text : "text";
        key = `input:${["checkbox", "radio", "range"].includes(value) ? value : "text"}`;
      }
      const rep = REPLACEMENTS[lib][key];
      const comp = rep && byName.get(rep[0]);
      if (comp && comp.exports.some((e) => e === "default" || e === rep[1].split(" ")[0])) at(node, `no-bare-html: use <${rep[1].split(" ")[0]}> from "${comp.importPath}" instead of <${tag}>.`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  const imports = analyzeImports(code, catalog);
  for (const u of imports.unknown) out.push({ source: "lint", message: `allowed-imports: "${u}" doesn't exist. Import only the listed components and ${extraImports(catalog).join(", ")}.` });
  if (!imports.hasDefaultExport) out.push({ source: "lint", message: "default-export: the file must default-export a component." });
  return out;
}
