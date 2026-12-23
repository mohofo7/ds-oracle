import { describe, expect, it } from "vitest";
import { generatorSystem, plannerSystem } from "../generate/prompts";
import { lint } from "../validate/lint";
import { packageRef } from "./packages";
import { systemLibrary, SystemSummarySchema, type SystemSummary } from "./system";

const summary: SystemSummary = {
  name: "Acme",
  components: [{ name: "button", title: "Button", description: "Runs an action.", importPath: "@acme/ui/button", exports: ["default", "ButtonGroup"], props: { Button: [{ name: "tone", type: '"calm" | "loud"', required: false }] }, examples: [] }],
  colors: ["blue-500"],
};
const stock = { light: { "--primary": "#000" }, dark: {} };

describe("an uploaded library in the prompts and the linter", () => {
  it("replaces the components, import paths and colors", () => {
    const { catalog, tokens } = systemLibrary(summary, stock);
    expect(plannerSystem(catalog)).toContain("built only from the Acme component library");
    const prompt = generatorSystem(catalog, catalog.components, tokens);
    expect(prompt).toContain('import Button, { ButtonGroup } from "@acme/ui/button"');
    expect(prompt).toContain("(tokens: blue-500)");
    expect(systemLibrary({ ...summary, colors: [] }, stock).tokens).toBe(stock);
  });

  it("allows its own colors, also when they are named like Tailwind's", () => {
    const catalog = { ...systemLibrary(summary, stock).catalog, colors: summary.colors };
    const code = (c: string) => `import Button from "@acme/ui/button"\nexport default () => <Button className="${c}">Go</Button>`;
    expect(lint(code("bg-blue-500"), catalog)).toEqual([]);
    expect(lint(code("bg-blue-500 text-red-500"), catalog)[0].message).toContain('"text-red-500"');
    expect(lint(`export default () => <button>Go</button>`, catalog)[0].message).toContain('use <Button> from "@acme/ui/button"');
  });

  it("rejects a summary that doesn't look like one", () => {
    expect(SystemSummarySchema.safeParse({ ...summary, components: [{ ...summary.components[0], exports: ['x } from "evil"'] }] }).success).toBe(false);
  });
});

it("maps the packages components import to what the preview has", () => {
  expect(packageRef("@radix-ui/react-dropdown-menu")).toEqual({ package: "radix-ui", member: "DropdownMenu" });
  expect(packageRef("@base-ui/react/dialog")).toEqual({ package: "@base-ui/react" });
  expect(packageRef("next/link")).toBeUndefined();
});
