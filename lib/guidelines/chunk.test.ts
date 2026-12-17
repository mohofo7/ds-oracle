import { describe, expect, it } from "vitest";
import { chunkPage, cleanMarkdown } from "./chunk";

const w = (n: number, p = "w") => Array.from({ length: n }, (_, i) => `${p}${i}`).join(" ");

describe("cleanMarkdown", () => {
  it("strips noise and keeps prose", () => {
    const raw = [
      "---\ntitle: X\n---",
      'import X from "y"',
      "<PageDescription>Keep this</PageDescription>",
      '{% from "x" import y %}',
      "{{ example({\n  a: 1\n}) }}",
      "```jsx\nconst a = 1;\n```",
      "<!-- c -->",
      "![alt](img.png)",
      "## When to use",
      "- item",
    ].join("\n\n");
    const out = cleanMarkdown(raw);
    expect(out).toContain("Keep this");
    expect(out).toContain("## When to use");
    expect(out).toContain("- item");
    for (const bad of ["title: X", "import", "<Page", "{%", "{{", "const a", "<!--", "img.png"]) expect(out).not.toContain(bad);
  });
});

describe("chunkPage", () => {
  const paras = [1, 2, 3, 4].map((i) => w(100, `p${i}_`)).join("\n\n");
  const markdown = [
    w(25, "intro"),
    `## When to use\n\n${w(60)}`,
    `### Do\n\n${w(10, "d")}`,
    "## Code\n\n```js\nfoo()\n```",
    "## Nunjucks\n\n" + w(80, "n"),
    `## Content\n\n${paras}`,
  ].join("\n\n");
  const chunks = chunkPage({ source: "carbon", page: "Modal", slug: "modal", url: "https://x/modal", markdown });
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

  it("drops code-only and implementation sections", () => {
    expect(chunks.some((c) => /^(code|nunjucks|html|react|rails|figma|how to use the nunjucks macro|implementation|props|api)/i.test(c.heading))).toBe(false);
  });
  it("makes an intro chunk titled by the page", () => {
    expect(chunks[0]).toMatchObject({ heading: "Modal", id: "carbon/modal#modal", source: "carbon", page: "Modal", url: "https://x/modal" });
  });
  it("merges a short section into the previous chunk", () => {
    const c = chunks.find((c) => c.id === "carbon/modal#when-to-use")!;
    expect(c.text).toContain("d0");
    expect(chunks.some((c) => c.heading === "Do")).toBe(false);
  });
  it("splits long sections at paragraphs, ids deduped", () => {
    const ids = chunks.map((c) => c.id).filter((i) => i.includes("#content"));
    expect(ids).toEqual(["carbon/modal#content", "carbon/modal#content-2", "carbon/modal#content-3", "carbon/modal#content-4"]);
    for (const c of chunks) expect(words(c.text)).toBeLessThanOrEqual(180);
  });
  it("drops short text before the first heading", () => {
    const out = chunkPage({ source: "carbon", page: "P", slug: "p", url: "u", markdown: `${w(10)}\n\n## A\n\n${w(50)}` });
    expect(out.map((c) => c.id)).toEqual(["carbon/p#a"]);
  });
});
