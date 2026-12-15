import { expect, it } from "vitest";
import { mean, recallAtK, retrievalMarkdown } from "./metrics";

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
