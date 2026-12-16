import type { ComponentRecord, Example, Tokens } from "../catalog";

export const IMPORT_BASE = "@/components/ui";

const toTitle = (name: string) => name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
export const toPascal = (name: string) => toTitle(name).replace(/ /g, "");

/** Frontmatter title/description and the ## Usage code blocks of a docs .mdx file. */
export function parseMdx(mdx: string): { title?: string; description?: string; usage: string[] } {
  const fm = mdx.match(/^---\n([\s\S]*?)\n---/);
  const field = (k: string) => fm?.[1].match(new RegExp(`^${k}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^["']|["']$/g, "");
  const usageSection = mdx.split(/^## Usage\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const usage = [...usageSection.matchAll(/```tsx[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  return { title: field("title"), description: field("description"), usage };
}

/** Names in the file's `export { ... }` and `export function|const`. */
export function findExports(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, "").trim();
      if (name && !part.trim().startsWith("type ")) out.push(name);
    }
  }
  for (const m of src.matchAll(/export\s+(?:function|const)\s+(\w+)/g)) out.push(m[1]);
  return [...new Set(out)];
}

/** `import { Dialog as DialogPrimitive } from "radix-ui"` gives "Dialog". */
export function findRadixPrimitive(src: string): string | null {
  const m = src.match(/import\s*\{([^}]*)\}\s*from\s*"radix-ui"/);
  if (!m) return null;
  const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
  return names.join(", ") || null;
}

/** Main export first: the PascalCase of the name if exported, else the first component-like export. */
export function orderExports(name: string, exports: string[]): string[] {
  const main = exports.find((e) => e === toPascal(name)) ?? exports.find((e) => /^[A-Z]/.test(e)) ?? exports[0];
  return main ? [main, ...exports.filter((e) => e !== main)] : exports;
}

/** Map each example file to the component with the longest name it starts with ("button-group-demo" is button-group's). */
export function assignExamples(componentNames: string[], exampleFiles: string[]): Record<string, string[]> {
  const sorted = [...componentNames].sort((a, b) => b.length - a.length);
  const out: Record<string, string[]> = Object.fromEntries(componentNames.map((n) => [n, []]));
  for (const f of exampleFiles) {
    const base = f.replace(/\.tsx$/, "");
    const owner = sorted.find((n) => base === n || base.startsWith(`${n}-`));
    if (owner) out[owner].push(f);
  }
  // Prefer "<name>-demo" first, then shorter (simpler) files.
  for (const n of componentNames) out[n].sort((a, b) => Number(b === `${n}-demo.tsx`) - Number(a === `${n}-demo.tsx`) || a.length - b.length);
  return out;
}

/** Rewrite upstream registry import paths to the path generated code uses. */
export const normalizeImports = (code: string) => code.replace(/@\/registry\/new-york-v4\/ui\//g, `${IMPORT_BASE}/`);

const MAX_EXAMPLE_CHARS = 2500;

export function pickExamples(usage: string[], files: { name: string; code: string }[]): Example[] {
  const out: Example[] = [];
  // Usage section: an import block and a JSX snippet. Join them into one example.
  if (usage.length) out.push({ title: "Usage", code: usage.join("\n\n") });
  for (const f of files) {
    if (out.length >= 3) break;
    if (f.code.length > MAX_EXAMPLE_CHARS) continue;
    out.push({ title: f.name.replace(/\.tsx$/, ""), code: normalizeImports(f.code.trim()) });
  }
  return out;
}

/** Text that represents a component in the vector index: name + description + prop names + example summary. */
export function embeddingText(c: ComponentRecord): string {
  const propNames = [...new Set(Object.values(c.props).flat().map((p) => p.name))];
  const used = new Set<string>();
  for (const e of c.examples) for (const m of e.code.matchAll(/<([A-Z]\w+)/g)) used.add(m[1]);
  return [
    `${c.title}: ${c.description}`,
    c.keywords?.length ? `Also: ${c.keywords.join(", ")}` : "",
    c.subComponents.length ? `Parts: ${c.subComponents.join(", ")}` : "",
    propNames.length ? `Props: ${propNames.join(", ")}` : "",
    c.examples.length ? `Examples: ${c.examples.map((e) => e.title).join(", ")}; uses ${[...used].join(", ")}` : "",
  ].filter(Boolean).join("\n");
}

/** CSS custom properties in `:root { }` and `.dark { }`. */
export function parseTokens(css: string): Tokens {
  const block = (sel: string) => {
    const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(".", "\\.")}\\s*\\{([^}]*)\\}`));
    const vars: Record<string, string> = {};
    for (const v of m?.[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g) ?? []) vars[v[1]] = v[2].trim();
    return vars;
  };
  return { light: block(":root"), dark: block(".dark") };
}

export { toTitle };
