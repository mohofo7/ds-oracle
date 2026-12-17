import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { customChunks, pagesFor, parseBuiltin } from "./ingest";

const f = (path: string, markdown = "# T\n\nbody") => ({ path, markdown });

describe("pagesFor", () => {
  it("maps Carbon component usage and pattern pages", () => {
    const [m] = pagesFor("carbon", [f("components/modal/usage.mdx", "---\ntitle: Modal\n---\nx")]);
    expect(m).toMatchObject({ page: "Modal", slug: "modal", url: "https://carbondesignsystem.com/components/modal/usage/" });
    const [p] = pagesFor("carbon", [f("patterns/empty-states-pattern.mdx")]);
    expect(p.url).toBe("https://carbondesignsystem.com/patterns/empty-states-pattern/");
    const [q] = pagesFor("carbon", [f("patterns/dialog-pattern/index.mdx")]);
    expect(q).toMatchObject({ slug: "dialog-pattern", url: "https://carbondesignsystem.com/patterns/dialog-pattern/" });
  });

  it("maps GOV.UK pages, title from front matter", () => {
    const [b] = pagesFor("govuk", [f("components/button/index.md", "---\ntitle: Button\n---\nx")]);
    expect(b).toMatchObject({ page: "Button", slug: "button", url: "https://design-system.service.gov.uk/components/button/" });
    expect(pagesFor("govuk", [f("patterns/page-not-found-pages/index.md")])[0].url).toBe("https://design-system.service.gov.uk/patterns/page-not-found-pages/");
  });

  it("maps Primer pages and skips listings, deprecated and framework-specific pages", () => {
    const out = pagesFor("primer", [
      f("components/button.mdx"),
      f("ui-patterns/empty-states.mdx"),
      f("ui-patterns/forms/overview.mdx"),
      f("components/index.mdx"),
      f("components/button/react/deprecated.mdx"),
      f("ui-patterns/forms/rails.mdx"),
    ]);
    expect(out.map((p) => p.url)).toEqual([
      "https://primer.style/product/components/button/",
      "https://primer.style/product/ui-patterns/empty-states/",
      "https://primer.style/product/ui-patterns/forms/overview/",
    ]);
  });

  it("falls back to the first H1, then to the slug in Title Case", () => {
    expect(pagesFor("primer", [f("components/tree-view.mdx", "# Tree thing\n\nx")])[0].page).toBe("Tree thing");
    expect(pagesFor("primer", [f("components/tree-view.mdx", "x")])[0].page).toBe("Tree View");
  });
});

describe("builtin rules", () => {
  const chunks = parseBuiltin(fs.readFileSync("guidelines/builtin.md", "utf8"));
  it("parses the real file", () => {
    expect(chunks.length).toBeGreaterThanOrEqual(15);
    expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
    const c = chunks.find((x) => x.id === "builtin/ux-confirm-destructive");
    expect(c).toMatchObject({ source: "builtin", heading: expect.any(String), url: "" });
    expect(c?.text).toContain("Source:");
  });
  it("has the required ids", () => {
    for (const id of ["one-primary", "confirm-destructive", "placeholder-label", "empty-state", "error-state", "button-verb", "label-above-input", "group-related-fields", "visible-status", "consistent-wording"])
      expect(chunks.map((c) => c.id)).toContain(`builtin/ux-${id}`);
  });
});

describe("customChunks", () => {
  it("skips README.md and chunks the rest", () => {
    const body = `## Tone\n\n${"word ".repeat(50)}`;
    const out = customChunks([f("README.md", body), f("brand.md", body)]);
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((c) => c.source === "custom" && c.url === "" && c.id.startsWith("custom/brand#"))).toBe(true);
  });
});
