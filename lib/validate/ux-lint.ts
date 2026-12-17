import ts from "typescript";
import type { LibraryId } from "../libraries";
import type { Problem } from "./problems";

type El = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const TEXT_INPUTS: Record<LibraryId, string[]> = {
  shadcn: ["Input", "Textarea"],
  mantine: ["TextInput", "Textarea", "PasswordInput", "NumberInput", "Select", "NativeSelect", "Autocomplete"],
};
/** Ancestors that label an input they wrap. */
const LABEL_CONTEXT = /^(FormItem|FormControl|Label|Field|FieldContent)$/;
/** Ancestors that are already a confirmation step. */
const CONFIRM_CONTEXT = /^(AlertDialog\w*|Dialog\w*|Modal|Drawer)$/;

/** UX lint rules (ids match guidelines/builtin.md): one primary action, confirm destructive actions, no placeholder-only labels. */
export function uxLint(code: string, library: LibraryId): Problem[] {
  const sf = ts.createSourceFile("gen.tsx", code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const out: Problem[] = [];
  const add = (node: ts.Node, rule: string, text: string) =>
    out.push({ source: "ux", line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, message: `${rule}: ${text}`, guideline: `builtin/${rule}` });

  const opening = (n: ts.Node): El | undefined =>
    ts.isJsxSelfClosingElement(n) ? n : ts.isJsxElement(n) ? n.openingElement : undefined;
  const tagOf = (el: El) => el.tagName.getText(sf);
  const attr = (el: El, name: string) => el.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(sf) === name);
  /** String value of an attribute, "" when present without a literal string value, undefined when absent. */
  const attrText = (el: El, name: string) => {
    const a = attr(el, name);
    if (!a) return undefined;
    const i = a.initializer;
    if (i && ts.isStringLiteral(i)) return i.text;
    if (i && ts.isJsxExpression(i) && i.expression && ts.isStringLiteralLike(i.expression)) return i.expression.text;
    return "";
  };

  // Ids that some <Label htmlFor> points at.
  const labelled = new Set<string>();
  const labelFor = (n: ts.Node) => {
    const el = opening(n);
    if (el && tagOf(el) === "Label") {
      const f = attrKey(el, "htmlFor");
      if (f) labelled.add(f);
    }
    ts.forEachChild(n, labelFor);
  };

  const isPrimary = (el: El) => {
    const v = attrText(el, "variant");
    if (attrText(el, "size") === "icon") return false;
    if (library === "mantine" && attrText(el, "color")?.startsWith("red")) return false;
    return v === undefined || v === (library === "mantine" ? "filled" : "default");
  };
  const isDestructive = (el: El) =>
    library === "mantine" ? /^red(\.|$)/.test(attrText(el, "color") ?? "") : attrText(el, "variant") === "destructive";
  /** onClick that opens a dialog or sets state a dialog reads: open*, show*, toggle*, setOpen, setConfirm..., setDeleteTarget. */
  const opensDialog = (el: El) => {
    const a = attr(el, "onClick");
    let e = a?.initializer && ts.isJsxExpression(a.initializer) ? a.initializer.expression : undefined;
    if (e && (ts.isArrowFunction(e) || ts.isFunctionExpression(e))) {
      let body: ts.Node = e.body;
      if (ts.isBlock(body)) body = body.statements.length === 1 && ts.isExpressionStatement(body.statements[0]) ? body.statements[0].expression : body;
      e = body as ts.Expression;
    }
    if (e && ts.isCallExpression(e)) e = e.expression;
    const name = e && (ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : undefined);
    return !!name && /^(open|show|toggle|set\w*(Open|Confirm|Dialog|Modal|Target|Delet))/.test(name);
  };
  /** Literal value, or the expression text for {id}, so id={x} and htmlFor={x} match. */
  const attrKey = (el: El, name: string) => {
    const a = attr(el, name);
    const i = a?.initializer;
    return i && ts.isJsxExpression(i) && i.expression ? i.expression.getText(sf) : attrText(el, name) || undefined;
  };
  const hasAncestor = (n: ts.Node, re: RegExp) => {
    for (let p = n.parent; p; p = p.parent) {
      const el = ts.isJsxElement(p) ? p.openingElement : undefined;
      if (el && re.test(tagOf(el))) return true;
    }
    return false;
  };

  labelFor(sf);
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const primaries = node.children.map(opening).filter((el): el is El => !!el && tagOf(el) === "Button" && isPrimary(el));
      if (primaries.length > 1) add(primaries[1], "ux-one-primary", `${primaries.length} primary buttons sit side by side. Keep one primary action; give the others variant="${library === "mantine" ? "default" : "outline"}" or a subtler variant.`);
    }
    const el = opening(node);
    if (el) {
      const tag = tagOf(el);
      if (tag === "Button" && isDestructive(el) && !hasAncestor(node, CONFIRM_CONTEXT) && !opensDialog(el)) {
        add(el, "ux-confirm-destructive", `destructive button runs directly. Ask for confirmation first (${library === "mantine" ? "open a Modal" : "wrap it in AlertDialog"}).`);
      }
      if (TEXT_INPUTS[library].includes(tag) && attr(el, "placeholder")) {
        const id = attrKey(el, "id");
        const hasLabel = library === "mantine" ? !!attr(el, "label") : !!(id && labelled.has(id)) || hasAncestor(node, LABEL_CONTEXT);
        if (!hasLabel && !attr(el, "aria-label") && !attr(el, "aria-labelledby")) {
          add(el, "ux-placeholder-label", `<${tag}> has a placeholder but no visible label. Add ${library === "mantine" ? "a label prop" : "a <Label htmlFor> matching its id"}; placeholders disappear while typing.`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}
