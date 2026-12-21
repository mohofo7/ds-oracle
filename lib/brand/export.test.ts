import ts from "typescript";
import { expect, it } from "vitest";
import { brandModuleSource } from "./export";
import { emptyKit, type BrandKit } from "./kit";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const kit: BrandKit = {
  ...emptyKit(),
  name: 'Acme "quoted"\n*/ name',
  theme: { primary: "#1e3a8a", radius: "lg", fontBody: { kind: "file", family: "Inter", data: "data:font/woff2;base64,AAAA" } },
  logo: { data: png, alt: "Acme logo" },
  images: [{ name: "hero", label: "Team at work", data: png }],
};

const diagnostics = (src: string) =>
  (ts.createSourceFile("brand.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics;

it("shadcn: exports Logo, BrandImage and brandCss with the assets inline", () => {
  const src = brandModuleSource(kit, "shadcn");
  expect(src).toContain("export function Logo");
  expect(src).toContain("export function BrandImage");
  expect(src).toContain("export const brandCss");
  expect(src).toContain(png);
  expect(src).toContain("--primary:#1e3a8a");
  expect(src).toContain("@font-face");
  expect(src).not.toContain("@mantine/core");
  expect(diagnostics(src)).toHaveLength(0);
});

it("mantine: exports a createTheme theme from @mantine/core", () => {
  const src = brandModuleSource({ ...kit, logo: undefined, images: [] }, "mantine");
  expect(src).toContain('import { createTheme } from "@mantine/core"');
  expect(src).toContain("export const brandTheme = createTheme(");
  expect(src).not.toContain("export const brandCss");
  expect(src).toContain('"autoContrast":true');
  expect(diagnostics(src)).toHaveLength(0);
});

it("Logo falls back to the text Logo when the kit has no name and no logo", () => {
  const src = brandModuleSource({ ...emptyKit(), name: "" }, "shadcn");
  expect(src).toContain('brandName || "Logo"');
  expect(src).not.toContain("_children");
});
