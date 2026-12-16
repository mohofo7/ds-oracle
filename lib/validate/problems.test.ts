import { expect, it } from "vitest";
import { formatProblems, renderProblems } from "./problems";

it("renderProblems keeps render errors and serious/critical axe violations", () => {
  expect(renderProblems({ ok: false, phase: "compile", message: "bad" })).toEqual([{ source: "render", message: "compile error: bad" }]);
  const r = renderProblems({ ok: true, violations: [
    { id: "button-name", impact: "critical", help: "Buttons must have discernible text", targets: ["button"] },
    { id: "x", impact: "minor", help: "meh", targets: [] },
  ] });
  expect(r).toEqual([{ source: "axe", message: "button-name (critical): Buttons must have discernible text. Elements: button" }]);
});

it("formatProblems caps the list", () => {
  const ps = Array.from({ length: 3 }, (_, i) => ({ source: "lint" as const, line: i + 1, message: `m${i}` }));
  expect(formatProblems(ps, 2)).toBe("- [lint] line 1: m0\n- [lint] line 2: m1\n- …and 1 more");
});
