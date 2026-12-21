import { expect, it } from "vitest";
import type { Catalog, ComponentRecord } from "../catalog";
import { analyzeImports, extractCode, parseImports } from "./analyze";

const comp = (name: string, exports: string[]) => ({ name, importPath: `@/components/ui/${name}`, exports }) as ComponentRecord;
const catalog = { library: "t", commit: "x", components: [comp("button", ["Button", "buttonVariants"]), comp("card", ["Card", "CardHeader"])] } as Catalog;

it("extractCode takes the first fence, tolerating an unterminated one", () => {
  expect(extractCode("Here:\n```tsx\nconst a = 1\n```\nbye")).toBe("const a = 1\n");
  expect(extractCode("```tsx\nconst a = 1")).toBe("const a = 1\n");
  expect(extractCode("const b = 2")).toBe("const b = 2\n");
});

it("parseImports", () => {
  expect(parseImports(`import React, { useState as uS } from "react"\nimport * as X from "x"\nimport "./a.css"`)).toEqual([
    { source: "react", names: ["default", "useState"] },
    { source: "x", names: ["*"] },
    { source: "./a.css", names: [] },
  ]);
});

it("analyzeImports reports used components and imports that don't exist", () => {
  const code = `import { useState } from "react"
import { Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardBody } from "@/components/ui/card"
import { Modal } from "@/components/ui/modal"
import axios from "axios"
export default function X() { return null }`;
  expect(analyzeImports(code, catalog)).toEqual({
    used: ["button", "card"],
    unknown: ["CardBody from @/components/ui/card", "@/components/ui/modal", "axios"],
    hasDefaultExport: true,
  });
});

it("analyzeImports accepts @/brand for both libraries", () => {
  for (const id of ["shadcn", "mantine"] as const) {
    expect(analyzeImports('import { Logo } from "@/brand"', { ...catalog, id }).unknown).toEqual([]);
  }
});
