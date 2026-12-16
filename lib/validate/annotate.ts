import ts from "typescript";

export const LINE_ATTR = "data-dso-line";
export const NAME_ATTR = "data-dso-name";
export const PROPS_ATTR = "data-dso-props";

/** Up to 3 literal props (`variant=outline size=sm`), shown in the preview's hover label. */
function propsSummary(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement, sf: ts.SourceFile): string {
  const out: string[] = [];
  for (const a of node.attributes.properties) {
    if (!ts.isJsxAttribute(a) || out.length === 3) continue;
    const name = a.name.getText(sf);
    if (name === "className" || name === "key" || name.startsWith("on")) continue;
    const v = a.initializer;
    const value = !v ? "true" : ts.isStringLiteral(v) ? v.text : ts.isJsxExpression(v) && v.expression && ts.isLiteralExpression(v.expression) ? v.expression.text : "…";
    // Only characters that are safe inside a JSX string attribute.
    out.push(`${name}=${value.replace(/["{}<>&]/g, "").slice(0, 24)}`);
  }
  return out.join(" ");
}

/**
 * Tag every JSX element with the source line it starts on, its tag name and a few props, so the preview
 * can label an element on hover and a click can be mapped back to the code (click-to-edit). Only the preview gets this copy; the user's code is unchanged.
 * Components that don't forward unknown props simply won't be selectable.
 */
export function annotateLines(code: string): string {
  const sf = ts.createSourceFile("gen.tsx", code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const inserts: { pos: number; text: string }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      if (!/(^|\.)Fragment$/.test(tag)) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const props = propsSummary(node, sf);
        inserts.push({ pos: node.tagName.end + (node.typeArguments ? node.typeArguments.end - node.tagName.end : 0), text: ` ${LINE_ATTR}="${line}" ${NAME_ATTR}="${tag}"${props ? ` ${PROPS_ATTR}="${props}"` : ""}` });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  let out = code;
  for (const { pos, text } of inserts.sort((a, b) => b.pos - a.pos)) out = out.slice(0, pos) + text + out.slice(pos);
  return out;
}
