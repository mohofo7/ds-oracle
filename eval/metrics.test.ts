import { expect, it } from "vitest";
import { generationMarkdown, mean, recallAtK, retrievalMarkdown } from "./metrics";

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
    id, recall, precision: 1, used: [], missing: [], unknownImports, ok: true,
    attempts: attempts.map((n) => ({ problems: Array.from({ length: n }, () => ({ source: "lint", message: "no-raw-color: x" })) })),
    firstPass: attempts[0] === 0, final: attempts.at(-1) === 0, retries: attempts.length - 1,
    tokens: { input: 100, output: 50 }, ms: 2000, code: "",
  });
  const md = generationMarkdown([{ provider: "a:x", date: "", maxRetries: 3, perQuery: [q("q1", 1, [0]), q("q2", 0.5, [2, 0], ["axios"])] }]);
  expect(md).toContain("| `a:x` | 2 | 50% | 100% | 0.50 | 0.75 | 1.00 | 1 | 0 | 150 | 2.0 |");
  expect(md).toContain("| q2 | 0.50 | 2 → 0 |");
});
