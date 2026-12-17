import { expect, it } from "vitest";
import { generationMarkdown, generationSummary, mean, parseGuidelinesArg, recallAtK, retrievalMarkdown, type GenerationRun } from "./metrics";

it("recallAtK", () => {
  expect(recallAtK(["a", "b", "c", "d"], ["a", "d"], 3)).toBe(0.5);
  expect(recallAtK(["a"], [], 5)).toBe(1);
  expect(mean([1, 0])).toBe(0.5);
});

it("retrievalMarkdown has one column per provider", () => {
  const run = (provider: string, recall: number) => ({ provider, dimensions: 2, date: "", k: 5, recall, msPerQuery: 3, perQuery: [{ id: "q1", recall, missing: [], top: [] }] });
  const md = retrievalMarkdown([run("a:x", 0.5), run("b:y", 1)]);
  expect(md).toContain("| q1 | 0.50 | 1.00 |");
  expect(md).toContain("**0.500** | **1.000**");
});

it("generationMarkdown summarizes success rates and retries", () => {
  const q = (id: string, recall: number, attempts: number[], unknownImports: string[] = []) => ({
    id, uxFirst: 0, uxFinal: 0, reviewFinal: 0, recall, precision: 1, used: [], missing: [], unknownImports, ok: true,
    attempts: attempts.map((n) => ({ problems: Array.from({ length: n }, () => ({ source: "lint", message: "no-raw-color: x" })) })),
    firstPass: attempts[0] === 0, final: attempts.at(-1) === 0, retries: attempts.length - 1,
    tokens: { input: 100, output: 50 }, ms: 2000, code: "",
  });
  const md = generationMarkdown([{ provider: "a:x", guidelines: "builtin", customFiles: [], date: "", maxRetries: 3, perQuery: [q("q1", 1, [0]), q("q2", 0.5, [2, 0], ["axios"])] }]);
  expect(md).toContain("| `a:x` | builtin | 2 | 50% | 100% | 0.50 | 0.75 | 1.00 | 0.0 → 0.0 | 0.0 | 1 | 0 | 150 | 2.0 |");
  expect(md).toContain("| q2 | 0.50 | 2 → 0 |");
});

it("parseGuidelinesArg", () => {
  expect(parseGuidelinesArg([])).toEqual({ settings: { builtin: true, sources: [] }, off: false, label: "builtin" });
  expect(parseGuidelinesArg(["--guidelines", "off"])).toEqual({ settings: { builtin: false, sources: [] }, off: true, label: "off" });
  expect(parseGuidelinesArg(["--guidelines", "builtin,carbon"])).toMatchObject({ settings: { builtin: true, sources: ["carbon"] }, off: false, label: "builtin+carbon" });
  expect(() => parseGuidelinesArg(["--guidelines", "bogus"])).toThrow();
});

const run = (guidelines: string, problems: { source: string; message: string }[]): GenerationRun => ({
  provider: "a:x", guidelines, customFiles: [], date: "", maxRetries: 3,
  perQuery: [{
    id: "q1", uxFirst: 2, uxFinal: 1, reviewFinal: 3, recall: 1, precision: 1, used: [], missing: [], unknownImports: [], ok: true,
    attempts: [{ problems }], firstPass: true, final: true, retries: 0, tokens: { input: 1, output: 1 }, ms: 1000, code: "",
  }],
});

it("generationSummary counts success on mechanical problems only", () => {
  const s = generationSummary(run("builtin", [{ source: "ux", message: "a" }, { source: "guidelines", message: "b" }]));
  expect([s.firstPass, s.final]).toEqual([1, 1]);
  expect(generationSummary(run("builtin", [{ source: "lint", message: "a" }])).firstPass).toBe(0);
});

it("generationMarkdown shows one row per provider and guidelines label", () => {
  const md = generationMarkdown([run("off", []), run("builtin", [])]);
  expect(md).toContain("| `a:x` | off |");
  expect(md).toContain("| `a:x` | builtin |");
  expect(md).toContain("UX lint (first → final)");
  expect(md).toContain("2.0 → 1.0");
});
