import { describe, expect, it } from "vitest";
import { assignExamples, embeddingText, findExports, findRadixPrimitive, normalizeImports, orderExports, parseMdx, parseTokens, pickExamples } from "./extract";
import type { ComponentRecord } from "../catalog";

describe("parseMdx", () => {
  it("reads frontmatter and usage blocks", () => {
    const mdx = `---\ntitle: Card\ndescription: Displays a card.\n---\n\n## Installation\n\n\`\`\`tsx\nnot this\n\`\`\`\n\n## Usage\n\n\`\`\`tsx showLineNumbers\nimport { Card } from "@/components/ui/card"\n\`\`\`\n\n\`\`\`tsx\n<Card />\n\`\`\`\n\n## Examples\n\n\`\`\`tsx\nnor this\n\`\`\``;
    expect(parseMdx(mdx)).toEqual({ title: "Card", description: "Displays a card.", usage: ['import { Card } from "@/components/ui/card"', "<Card />"] });
  });
});

describe("findExports / orderExports", () => {
  const src = `function A(){}\nexport { CardHeader, Card, cardVariants as variants, type CardProps }\nexport function useCard() {}`;
  it("finds value exports and skips types", () => {
    expect(findExports(src)).toEqual(["CardHeader", "Card", "variants", "useCard"]);
  });
  it("puts the main component first", () => {
    expect(orderExports("card", ["CardHeader", "Card"])).toEqual(["Card", "CardHeader"]);
    expect(orderExports("sonner", ["Toaster"])).toEqual(["Toaster"]);
  });
});

it("findRadixPrimitive", () => {
  expect(findRadixPrimitive(`import { Dialog as DialogPrimitive } from "radix-ui"`)).toBe("Dialog");
  expect(findRadixPrimitive(`import { cn } from "cn"`)).toBeNull();
});

it("assignExamples picks the longest matching component", () => {
  const r = assignExamples(["button", "button-group"], ["button-demo.tsx", "button-group-demo.tsx", "button-as-child.tsx", "unrelated.tsx"]);
  expect(r).toEqual({ button: ["button-demo.tsx", "button-as-child.tsx"], "button-group": ["button-group-demo.tsx"] });
});

it("pickExamples keeps at most 3, skips huge files and rewrites imports", () => {
  const files = [
    { name: "x-demo.tsx", code: `import { X } from "@/registry/new-york-v4/ui/x"` },
    { name: "x-huge.tsx", code: "a".repeat(5000) },
    { name: "x-b.tsx", code: "b" },
    { name: "x-c.tsx", code: "c" },
  ];
  const r = pickExamples(["import", "<X />"], files);
  expect(r.map((e) => e.title)).toEqual(["Usage", "x-demo", "x-b"]);
  expect(r[1].code).toBe(`import { X } from "@/components/ui/x"`);
  expect(normalizeImports("@/registry/new-york-v4/ui/a")).toBe("@/components/ui/a");
});

it("embeddingText includes name, description, props and example components", () => {
  const c = {
    title: "Card", description: "A card.", subComponents: ["CardHeader"],
    props: { Card: [{ name: "size", type: "string", required: false }] },
    examples: [{ title: "Usage", code: "<Card><Button /></Card>" }],
  } as unknown as ComponentRecord;
  const t = embeddingText(c);
  expect(t).toContain("Card: A card.");
  expect(t).toContain("Props: size");
  expect(t).toContain("uses Card, Button");
});

it("parseTokens reads :root and .dark", () => {
  const css = `@theme inline { --color-x: var(--x); }\n:root {\n  --radius: 0.625rem;\n  --primary: oklch(0 0 0);\n}\n.dark {\n  --primary: oklch(1 0 0);\n}`;
  expect(parseTokens(css)).toEqual({ light: { "--radius": "0.625rem", "--primary": "oklch(0 0 0)" }, dark: { "--primary": "oklch(1 0 0)" } });
});
