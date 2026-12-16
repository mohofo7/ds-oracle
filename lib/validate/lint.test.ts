import { expect, it } from "vitest";
import { lint, type LintCatalog } from "./lint";

const catalog: LintCatalog = {
  components: ["button", "input", "checkbox", "label"].map((name) => ({ name, importPath: `@/components/ui/${name}`, exports: [name[0].toUpperCase() + name.slice(1)] })),
};
const rules = (code: string) => lint(code, catalog).map((p) => `${p.line ?? "-"} ${p.message.split(":")[0]}`);

it("passes clean code", () => {
  expect(rules(`import { Button } from "@/components/ui/button"\nexport default function A() { return <div className="bg-primary text-muted-foreground"><Button>Go</Button></div> }`)).toEqual([]);
});

it("flags raw colors in classes, styles and templates, but not plain text", () => {
  const code = `export default function A() {
  const c = \`border-\${1} text-red-500\`
  return <div className="bg-[#ff0000]" style={{ color: "rgb(0,0,0)" }}>Call #123 now</div>
}`;
  expect(rules(code)).toEqual(["2 no-raw-color", "3 no-raw-color", "3 no-raw-color"]);
});

it("flags bare HTML that has a library component, by input type", () => {
  const code = `export default function A() {
  return <form>
    <button>x</button>
    <input type="checkbox" />
    <input />
    <input type="radio" />
    <label>y</label>
    <textarea />
  </form>
}`;
  // radio-group and textarea aren't in this catalog, so they pass.
  expect(rules(code)).toEqual(["3 no-bare-html", "4 no-bare-html", "5 no-bare-html", "7 no-bare-html"]);
  expect(lint(code, catalog)[1].message).toContain("<Checkbox>");
});

it("flags unknown imports and a missing default export", () => {
  expect(rules(`import { Modal } from "@/components/ui/modal"\nexport const A = 1`)).toEqual(["- allowed-imports", "- default-export"]);
});

it("uses Mantine's components and import path for a Mantine catalog", () => {
  const mantine: LintCatalog = {
    id: "mantine",
    components: [
      { name: "button", importPath: "@mantine/core", exports: ["Button"] },
      { name: "text-input", importPath: "@mantine/core", exports: ["TextInput"] },
    ],
  };
  const problems = lint(`import { Button, Box } from "@mantine/core"
import { useDisclosure } from "@mantine/hooks"
export default function A() { return <div><button /><input type="email" /><Button color="#f00">x</Button></div> }`, mantine);
  const text = problems.map((p) => p.message).join("\n");
  expect(text).toContain('use <Button> from "@mantine/core" instead of <button>');
  expect(text).toContain('use <TextInput> from "@mantine/core" instead of <input>');
  expect(text).toContain("Use a theme color by name");
  expect(text).toContain('"Box from @mantine/core" doesn\'t exist');
  expect(text).not.toContain("@mantine/hooks\" doesn't exist");
});
