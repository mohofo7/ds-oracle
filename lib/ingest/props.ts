import path from "node:path";
import ts from "typescript";
import * as docgen from "react-docgen-typescript";
import type { PropInfo } from "../catalog";

/** Compiler options that resolve the vendored library's path aliases. */
export function vendorCompilerOptions(vendorDir: string): ts.CompilerOptions {
  return {
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
    strict: true,
    skipLibCheck: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ESNext,
    baseUrl: path.resolve(vendorDir),
    paths: { cn: ["./lib/utils.ts"], "@/registry/new-york-v4/*": ["./*"] },
  };
}

// HTML attributes inherited from React's types are noise: every <div> wrapper would list ~250 props.
const FROM_REACT_TYPES = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?@types\/react\//;

function typeString(t: docgen.PropItemType): string {
  if (t.name === "enum" && Array.isArray(t.value)) return (t.value as { value: string }[]).map((v) => v.value).join(" | ");
  return t.raw && t.raw.length < 120 ? t.raw : t.name;
}

/** Props per exported component, via react-docgen-typescript. */
export function docgenProps(files: string[], options: ts.CompilerOptions): Map<string, Record<string, PropInfo[]>> {
  const parser = docgen.withCompilerOptions(options, {
    shouldExtractLiteralValuesFromEnum: true,
    shouldRemoveUndefinedFromOptional: true,
    savePropValueAsString: true,
    propFilter: (p) => !p.parent || !FROM_REACT_TYPES.test(p.parent.fileName),
  });
  const out = new Map<string, Record<string, PropInfo[]>>();
  for (const doc of parser.parse(files)) {
    const file = path.resolve(doc.filePath);
    const byComponent = out.get(file) ?? {};
    byComponent[doc.displayName] = Object.values(doc.props).map((p) => ({
      name: p.name,
      type: typeString(p.type),
      required: p.required,
      ...(p.defaultValue?.value !== undefined && p.defaultValue.value !== "" && { default: String(p.defaultValue.value) }),
    }));
    out.set(file, byComponent);
  }
  return out;
}

/**
 * Fallback with the TS compiler API: the first parameter's destructured names of each exported
 * function. Less detail (no types), but works where docgen finds nothing.
 */
export function tsFallbackProps(file: string, source: string, exportNames: string[]): Record<string, PropInfo[]> {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const out: Record<string, PropInfo[]> = {};
  sf.forEachChild((node) => {
    if (!ts.isFunctionDeclaration(node) || !node.name || !exportNames.includes(node.name.text)) return;
    const param = node.parameters[0];
    if (!param || !ts.isObjectBindingPattern(param.name)) return;
    out[node.name.text] = param.name.elements
      .filter((el) => !el.dotDotDotToken && ts.isIdentifier(el.name))
      .map((el) => {
        const name = (el.propertyName ?? el.name).getText(sf);
        return { name, type: "unknown", required: !el.initializer, ...(el.initializer && { default: el.initializer.getText(sf) }) };
      })
      .filter((p) => p.name !== "className");
  });
  return out;
}
