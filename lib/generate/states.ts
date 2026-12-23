import ts from "typescript";
import type { LibraryId } from "../libraries";
import { UI_STATES, type UiState } from "../ui-states";

/** Components the extra states are built from, added to the generator's docs next to the planned ones. */
export const STATE_COMPONENTS: Record<LibraryId, string[]> = {
  shadcn: ["skeleton", "empty", "alert", "button"],
  mantine: ["skeleton", "empty-state", "alert", "button"],
};

/** The extra states a file can show: its default export takes a `state` prop and the code names them. */
export function statesIn(code: string): UiState[] {
  const sf = ts.createSourceFile("gen.tsx", code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const functions = new Map<string, ts.SignatureDeclaration>();
  let exported: ts.SignatureDeclaration | string | undefined;
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st)) {
      if (st.name) functions.set(st.name.text, st);
      if (st.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) exported = st;
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) functions.set(d.name.text, d.initializer);
      }
    } else if (ts.isExportAssignment(st)) {
      if (ts.isIdentifier(st.expression)) exported = st.expression.text;
      else if (ts.isArrowFunction(st.expression) || ts.isFunctionExpression(st.expression)) exported = st.expression;
    }
  }
  const fn = typeof exported === "string" ? functions.get(exported) : exported;
  const props = fn?.parameters[0]?.name;
  if (!props || !ts.isObjectBindingPattern(props) || !props.elements.some((e) => (e.propertyName ?? e.name).getText(sf) === "state")) return [];
  const named = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n)) named.add(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return UI_STATES.filter((s) => named.has(s));
}
