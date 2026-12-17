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

describe("real-page findings", () => {
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
  const run = (markdown: string) => chunkPage({ source: "carbon", page: "P", slug: "p", url: "u", markdown });

  it("splits a 181-word paragraph into even pieces at sentence boundaries", () => {
    const sentences = Array.from({ length: 10 }, (_, i) => `${w(17, `s${i}_`)}.`).join(" ") + ` ${w(11, "t")}.`;
    const out = run(`## A\n\n${sentences}`);
    expect(out.length).toBe(2);
    for (const c of out) { expect(words(c.text)).toBeGreaterThan(60); expect(c.text.trim()).toMatch(/\.$/); }
  });
  it("joins a tiny trailing piece to the previous one", () => {
    const out = run(`## A\n\n${w(150, "a")}\n\n${w(25, "b")}\n\n${w(20, "c")}`);
    expect(out.map((c) => words(c.text))).toEqual([150 + 25, 20]);
  });
  it("skips an H3 under a skipped H2, keeps it under the next H2", () => {
    const out = run(`## Code\n\n${w(50)}\n\n### Variants\n\n${w(50, "v")}\n\n## Usage\n\n### Variants\n\n${w(50, "u")}`);
    expect(out.map((c) => c.text.slice(0, 2))).toEqual(["u0"]);
  });
  it("drops anchor-link lists and flattens links, JSX spaces and table padding", () => {
    const out = cleanMarkdown("<AnchorLinks>\n\n<AnchorLink>Overview</AnchorLink>\n\n</AnchorLinks>\n\nSee [the guide](https://a.b/c) and [x](<[https://y.z](https://y.z)>){' '}now.{`(preferred)`}\n\n| Key    | Action   |\n| ------ | -------- |");
    expect(out).not.toContain("Overview");
    expect(out).toContain("See the guide and x");
    expect(out).toContain("(preferred)");
    expect(out).not.toContain("`");
    expect(out).not.toMatch(/https|\{' '\}|  /);
  });
});
