import { describe, expect, it } from "vitest";
import type { Catalog } from "../catalog";
import type { Plan } from "../generate/prompts";
import { ALIAS_BOOST, guidelineQuery, MAX_CHUNKS, MAX_TOKENS, pickGuidelines, rankSource } from "./retrieve";
import type { GuidelineChunk } from "./types";

const ch = (id: string, text = "x"): GuidelineChunk => ({ id, source: "carbon", page: "p", heading: "h", text, url: "" });
const src = {
  chunks: [ch("carbon/modal#a"), ch("carbon/tabs#a"), ch("carbon/card#a"), ch("carbon/menu#a")],
  index: {
    provider: { id: "t", dimensions: 3 },
    items: [
      { id: "carbon/modal#a", vector: [1, 1, 0] },
      { id: "carbon/tabs#a", vector: [1, 0, 0] },
      { id: "carbon/card#a", vector: [0, 1, 0] },
      { id: "carbon/menu#a", vector: [0, 0, 1] },
    ],
  },
};

describe("rankSource", () => {
  it("returns at most k sorted hits", () => {
    const r = rankSource([1, 0, 0], src, [], 2);
    expect(r.map((h) => h.chunk.id)).toEqual(["carbon/tabs#a", "carbon/modal#a"]);
  });
  it("boosts alias page slugs", () => {
    const plain = rankSource([1, 0, 0], src, []).find((h) => h.chunk.id === "carbon/modal#a")!;
    const boosted = rankSource([1, 0, 0], src, ["alert-dialog"]).find((h) => h.chunk.id === "carbon/modal#a")!;
    expect(boosted.score - plain.score).toBeCloseTo(ALIAS_BOOST);
  });
});

describe("pickGuidelines", () => {
  const hit = (id: string, score: number, text = "x") => ({ chunk: ch(id, text), score });
  it("drops low scores, returns [] when all low", () => {
    expect(pickGuidelines([[hit("a/1", 0.1)], [hit("b/1", 0.2)]])).toEqual([]);
    expect(pickGuidelines([[hit("a/1", 0.5), hit("a/2", 0.1)]]).map((c) => c.id)).toEqual(["a/1"]);
  });
  it("caps chunk count", () => {
    const s = Array.from({ length: 4 }, (_, i) => [hit(`a/${i}`, 0.9), hit(`b/${i}`, 0.9), hit(`c/${i}`, 0.9)]);
    expect(pickGuidelines(s)).toHaveLength(MAX_CHUNKS);
  });
  it("stops before exceeding the token budget", () => {
    const big = "x".repeat(4000); // ~1000 tokens each
    expect(pickGuidelines([[hit("a/1", 0.9, big), hit("a/2", 0.9, big), hit("a/3", 0.9, big)]])).toHaveLength(2);
    expect(MAX_TOKENS).toBe(2500);
  });
});

it("guidelineQuery has names, purposes and component titles", () => {
  const catalog = { library: "x", commit: "", components: [{ name: "alert-dialog", title: "Alert Dialog" }] } as unknown as Catalog;
  const plan: Plan = { summary: "s", parts: [{ name: "Delete flow", purpose: "confirm removal", components: ["alert-dialog"], reason: "" }] };
  const q = guidelineQuery("delete things", plan, catalog);
  for (const s of ["delete things", "Delete flow", "confirm removal", "Alert Dialog"]) expect(q).toContain(s);
});
