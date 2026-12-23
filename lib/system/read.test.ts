import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { getLibrary } from "../server/library";
import { createTypechecker, type TypeBundle } from "../validate/typecheck";
import { buildTypeBundle } from "../validate/types-bundle";
import { cleanCss, colorNames, STOCK_COLORS } from "./css";
import { readSystem } from "./read";
import { SystemSummarySchema, type System } from "./system";

const system = (files: Record<string, string>, base = "@/components/ui"): System => ({ id: "t", name: "Acme", base, files });

// Needs vendor/ (pnpm vendor).
describe("readSystem", () => {
  let bundle: TypeBundle;
  beforeAll(() => {
    bundle = buildTypeBundle(path.resolve("."));
  }, 60_000);
  const read = (files: Record<string, string>, base?: string) => readSystem(ts, system(files, base), bundle);

  it("reads exports, props, defaults, descriptions and examples", () => {
    const { summary, skipped } = read({
      "Pill.tsx": `import * as React from "react"
import { cn } from "@/lib/utils"
import { TONES, type Tone } from "./tones"
export interface PillProps extends React.ComponentProps<"span"> { tone?: Tone; count: number }
/** A small status label.
 * @example <Pill count={2} tone="danger">Late</Pill>
 */
export const Pill = React.forwardRef<HTMLSpanElement, PillProps>(({ tone = "calm", count, className, ...props }, ref) => <span ref={ref} className={cn(TONES[tone], className)} {...props} />)
export const pillStyles = "x"`,
      "tones.ts": `export type Tone = "calm" | "danger"
export const TONES: Record<Tone, string> = { calm: "bg-muted", danger: "bg-destructive" }`,
      "date-field/index.tsx": `export default function DateField(props: { label: string }) { return <label>{props.label}<input type="date" /></label> }`,
    });
    expect(skipped).toEqual([]);
    expect(summary.components).toEqual([
      {
        name: "pill", title: "Pill", description: "A small status label.", importPath: "@/components/ui/Pill", exports: ["Pill", "pillStyles"],
        props: { Pill: [{ name: "tone", type: '"calm" | "danger"', required: false, default: '"calm"' }, { name: "count", type: "number", required: true }] },
        examples: [{ title: "From its docs", code: '<Pill count={2} tone="danger">Late</Pill>' }],
      },
      {
        name: "date-field", title: "Date Field", description: "", importPath: "@/components/ui/date-field", exports: ["default"],
        props: { DateField: [{ name: "label", type: "string", required: true }] }, examples: [],
      },
    ]);
  }, 30_000);

  it("leaves out components that need something the preview doesn't have, and says why", () => {
    const { summary, skipped } = read({
      "nav.tsx": `import Link from "next/link"\nexport const Nav = () => <Link href="/">Home</Link>`,
      "header.tsx": `import { Nav } from "./nav"\nexport const Header = () => <Nav />`,
      "typed.tsx": `import type { Metadata } from "next"\nexport const Typed = (p: { m?: Metadata }) => <p>{String(p.m)}</p>`,
      "panels.tsx": `import { PanelGroup } from "react-resizable-panels"\nexport const Panels = () => <PanelGroup direction="horizontal" />`,
    });
    expect(summary.components.map((c) => c.name)).toEqual(["typed"]); // a type-only import isn't needed to run it
    expect(skipped).toEqual([
      { file: "header.tsx", reason: 'imports nav.tsx, which needs "next/link"' },
      { file: "nav.tsx", reason: 'needs "next/link"' },
      { file: "panels.tsx", reason: `the preview's version of react-resizable-panels has no "PanelGroup"` },
    ]);
  }, 30_000);

  it("uses a root index file as the import path, and typechecks generated code against the library", () => {
    const r = read({
      "index.ts": `export { default as Tag } from "./tag"`,
      "tag.tsx": `export default function Tag({ label }: { label: string }) { return <b>{label}</b> }`,
      "inner.tsx": `export function Inner() { return null }`,
    }, "@acme/ui");
    expect(r.summary.components.map((c) => [c.name, c.importPath, c.exports])).toEqual([["inner", "@acme/ui/inner", ["Inner"]], ["tag", "@acme/ui", ["Tag"]]]);
    const check = createTypechecker(ts, r.bundle);
    expect(check(`import { Tag } from "@acme/ui"\nexport default () => <Tag label="a" />`)).toEqual([]);
    expect(check(`import { Tag } from "@acme/ui"\nexport default () => <Tag label={1} />`)[0].message).toMatch(/TS2322/);
    expect(check(`import { Button } from "@/components/ui/button"\nexport default () => <Button />`)[0].message).toMatch(/TS2307/);
  }, 30_000);

  it("reads the real shadcn/ui components as if someone uploaded them", () => {
    const dir = path.resolve("vendor/shadcn/ui");
    const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8").replace(/@\/registry\/new-york-v4\//g, "@/components/").replaceAll('"cn"', '"@/lib/utils"')]));
    const r = read(files);
    expect(r.skipped).toEqual([]);
    expect(r.summary.components.length).toBe(getLibrary().catalog.components.length);
    expect(SystemSummarySchema.parse(r.summary)).toEqual(r.summary);
    expect(r.summary.components.find((c) => c.name === "button")!.props.Button.map((p) => p.name)).toEqual(expect.arrayContaining(["variant", "size", "asChild"]));
  }, 60_000);
});

describe("css", () => {
  it("drops what can't be loaded and converts Tailwind 3 colors", () => {
    const css = cleanCss(`@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap");
@import "tailwindcss" source("../src");
@plugin "x" { a: b; }
@tailwind base;
@custom-variant dark (&:is(.dark *));
@theme inline { --font-sans: var(--font-inter); --color-brand: var(--brand); }
:root { --primary: 222.2 47.4% 11.2%; --brand: #f0f; }
.a { color: hsl(var(--primary)); background: hsl(var(--primary) / 0.5) }`);
    expect(css).not.toMatch(/import|plugin|@tailwind|font-inter/);
    expect(css).toContain("--font-sans: system-ui, sans-serif;");
    expect(css).toContain("@custom-variant dark");
    expect(css).toContain("--primary: hsl(222.2 47.4% 11.2%);");
    expect(css).toContain("color: var(--primary); background: hsl(from var(--primary) h s l / 0.5)");
    expect(colorNames(css)).toEqual(["brand", "primary"]);
  });

  it("knows shadcn's color tokens", () => {
    const theme = fs.readFileSync("vendor/shadcn/globals.css", "utf8");
    expect(STOCK_COLORS.filter((c) => !theme.includes(`--color-${c}:`))).toEqual([]);
  });
});
