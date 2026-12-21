import ts from "typescript";
import { BRAND_MODULE } from "../brand/module";
import type { Catalog } from "../catalog";
import { LIBRARIES } from "../libraries";

/** Imports generated code may use besides the library's components. */
export const extraImports = (catalog: Pick<Catalog, "id">) => LIBRARIES[catalog.id ?? "shadcn"].extraImports;

/** The code inside the first ```tsx fence, or the whole reply if there is no fence. */
export function extractCode(reply: string): string {
  const m = reply.match(/```(?:tsx|jsx|typescript|ts)?\s*\n([\s\S]*?)(?:```|$)/);
  return (m ? m[1] : reply).trim() + "\n";
}

export interface ImportInfo {
  source: string;
  names: string[];
}

export function parseImports(code: string): ImportInfo[] {
  const sf = ts.createSourceFile("gen.tsx", code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const out: ImportInfo[] = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
    const names: string[] = [];
    const clause = st.importClause;
    if (clause?.name) names.push("default");
    const nb = clause?.namedBindings;
    if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) names.push((el.propertyName ?? el.name).text);
    if (nb && ts.isNamespaceImport(nb)) names.push("*");
    out.push({ source: st.moduleSpecifier.text, names });
  }
  return out;
}

export interface ImportReport {
  /** Library components (by registry name) the code imports. */
  used: string[];
  /** Imports that don't exist: unknown module, or a name the module doesn't export. */
  unknown: string[];
  hasDefaultExport: boolean;
}

export function analyzeImports(code: string, catalog: Pick<Catalog, "id"> & { components: Pick<Catalog["components"][number], "name" | "importPath" | "exports">[] }): ImportReport {
  const used = new Set<string>();
  const unknown: string[] = [];
  for (const imp of parseImports(code)) {
    // shadcn/ui has one module per component; Mantine exports every component from @mantine/core.
    const comps = catalog.components.filter((c) => c.importPath === imp.source);
    if (comps.length) {
      for (const n of imp.names) {
        const comp = comps.find((c) => c.exports.includes(n));
        if (comp) used.add(comp.name);
        else unknown.push(`${n} from ${imp.source}`);
      }
    } else if (imp.source !== BRAND_MODULE && !extraImports(catalog).includes(imp.source)) {
      unknown.push(imp.source);
    }
  }
  return { used: [...used].sort(), unknown, hasDefaultExport: /export\s+default\s/.test(code) };
}
