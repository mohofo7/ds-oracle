import ts from "typescript";

export const LINE_ATTR = "data-dso-line";

/**
 * Tag every JSX element with the source line it starts on, so a click in the preview can be mapped
 * back to the code (click-to-edit). Only the preview gets this copy; the user's code is unchanged.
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
        inserts.push({ pos: node.tagName.end + (node.typeArguments ? node.typeArguments.end - node.tagName.end : 0), text: ` ${LINE_ATTR}="${line}"` });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  let out = code;
  for (const { pos, text } of inserts.sort((a, b) => b.pos - a.pos)) out = out.slice(0, pos) + text + out.slice(pos);
  return out;
}
