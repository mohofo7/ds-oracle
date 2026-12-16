import { expect, it } from "vitest";
import { parseCoreData, pickMantineExamples } from "./mantine";

it("reads Mantine's docs data without running it", () => {
  const docs = parseCoreData(`export const MDX_CORE_DATA: Record<string, Frontmatter> = {
  Button: { title: 'Button', package: '@mantine/core', slug: '/core/button', description: 'Button component', props: ['Button', 'ButtonGroup'], searchTags: 'cta, submit' },
  Guide: { title: 'Get started', slug: '/core/package', hideHeader: true },
};`);
  expect(docs).toEqual([
    { title: "Button", package: "@mantine/core", slug: "/core/button", description: "Button component", props: ["Button", "ButtonGroup"], searchTags: "cta, submit" },
    { title: "Get started", slug: "/core/package", hideHeader: true },
  ]);
});

it("keeps self-contained demos, usage first, as default exports", () => {
  const demo = (name: string, code: string) => ({ name: `Button.demo.${name}.tsx`, src: `const code = \`\n${code}\n\`;\nfunction Demo() {}` });
  const ok = (body: string) => `import { Button } from '@mantine/core';\n\nfunction Demo() {\n  return ${body};\n}`;
  const picked = pickMantineExamples(
    [
      demo("long", ok("<Button variant='filled' size='xl'>A long demo</Button>")),
      demo("usage", ok("<Button>Go</Button>")),
      demo("configurator", ok("<Button{{props}}>Go</Button>")),
      demo("icons", `import { IconX } from '@tabler/icons-react';\n${ok("<Button />")}`),
      demo("image", ok("<img src='https://x.test/a.png' />")),
      demo("data", ok("<Button>{elements.length}</Button>")),
    ],
    (code) => !code.includes("elements"),
  );
  expect(picked.map((e) => e.title)).toEqual(["usage", "long"]);
  expect(picked[0].code).toContain("export default function Demo(");
});
