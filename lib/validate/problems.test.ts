import { expect, it } from "vitest";
import { formatProblems, renderProblems, repairFeedback, stateProblems, type Problem } from "./problems";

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

it("renderProblems drops color-contrast only with skipContrast (a brand kit chose the colors)", () => {
  const r = { ok: true, violations: [
    { id: "color-contrast", impact: "serious", help: "Elements must meet minimum color contrast ratio thresholds", targets: ["button"] },
    { id: "image-alt", impact: "serious", help: "Images must have alternative text", targets: ["img"] },
  ] };
  expect(renderProblems(r).map((p) => p.message.split(" ")[0])).toEqual(["color-contrast", "image-alt"]);
  expect(renderProblems(r, { skipContrast: true }).map((p) => p.message.split(" ")[0])).toEqual(["image-alt"]);
});

it("tells the repair to keep the user's later instructions", () => {
  expect(repairFeedback("- [lint]: x")).not.toContain("asked for these changes");
  const f = repairFeedback("- [guidelines]: wording", ["Rename it to Update"]);
  expect(f).toContain("- Rename it to Update");
  expect(f).toContain("match the user's choice");
  expect(repairFeedback("- x", Array.from({ length: 9 }, (_, i) => `ask ${i} ${"y".repeat(400)}`)).length).toBeLessThan(2000);
});

it("stateProblems names the state and drops problems the normal screen has too", () => {
  const shared: Problem = { source: "axe", message: "color-contrast" };
  expect(stateProblems("error", [shared, { source: "axe", message: "button-name" }], [shared])).toEqual([{ source: "axe", message: "In the error state: button-name" }]);
});
