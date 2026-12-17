import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Catalog } from "../catalog";
import type { Plan } from "../generate/prompts";
import type { EmbeddingProvider } from "../providers/types";
import { hasAnyGuidelines, selectGuidelines } from "./guidelines";

const catalog = { library: "x", commit: "", components: [] } as unknown as Catalog;
const plan: Plan = { summary: "s", parts: [{ name: "a", purpose: "b", components: [], reason: "" }] };
const provider: EmbeddingProvider = { id: "fake", dimensions: 3, embed: async (t) => t.map(() => [1, 0, 0]) };
const chunk = (id: string, source = "carbon") => ({ id, source, page: "p", heading: "h", text: "t", url: "" });

function mk(files: Record<string, unknown>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gl-"));
  for (const [f, v] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), JSON.stringify(v));
  }
  return dir;
}
const idx = (ids: string[], id = "fake") => ({ provider: { id, dimensions: 3 }, items: ids.map((i) => ({ id: i, vector: [1, 0, 0] })) });
afterEach(() => vi.restoreAllMocks());

describe("selectGuidelines", () => {
  it("returns built-in with no corpus data and does not throw", async () => {
    const dir = mk({ "builtin.json": [chunk("builtin/a", "builtin")] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await selectGuidelines("r", plan, catalog, { builtin: true, sources: ["carbon"] }, {}, { dir, provider });
    expect(r.builtin).toHaveLength(1);
    expect(r.retrieved).toEqual([]);
    await selectGuidelines("r", plan, catalog, { builtin: true, sources: ["carbon"] }, {}, { dir, provider });
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it("retrieves from a valid index; includeCustom false skips custom", async () => {
    const dir = mk({
      "carbon/chunks.json": [chunk("carbon/modal#a")], "carbon/index.json": idx(["carbon/modal#a"]),
      "custom/chunks.json": [chunk("custom/mine#a", "custom")], "custom/index.json": idx(["custom/mine#a"]),
    });
    const s = { builtin: false, sources: ["carbon" as const] };
    expect((await selectGuidelines("r", plan, catalog, s, {}, { dir, provider })).retrieved.map((c) => c.id)).toEqual(["custom/mine#a", "carbon/modal#a"]);
    expect((await selectGuidelines("r", plan, catalog, s, { includeCustom: false }, { dir, provider })).retrieved.map((c) => c.id)).toEqual(["carbon/modal#a"]);
  });
  it("warns once and skips an index from another provider", async () => {
    const dir = mk({ "carbon/chunks.json": [chunk("carbon/modal#a")], "carbon/index.json": idx(["carbon/modal#a"], "other") });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = { builtin: false, sources: ["carbon" as const] };
    for (let i = 0; i < 2; i++) expect((await selectGuidelines("r", plan, catalog, s, {}, { dir, provider })).retrieved).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it("treats a stale index (ids differ from chunks.json) as unusable", async () => {
    const dir = mk({ "govuk/chunks.json": [chunk("govuk/a#1"), chunk("govuk/b#1")], "govuk/index.json": idx(["govuk/a#1", "govuk/gone#1"]) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await selectGuidelines("r", plan, catalog, { builtin: false, sources: ["govuk"] }, {}, { dir, provider });
    expect(r.retrieved).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("pnpm ingest"));
  });
  it("passes trimmed pasted text through", async () => {
    const dir = mk({});
    const r = await selectGuidelines("r", plan, catalog, { builtin: false, sources: [], custom: "  hi " }, {}, { dir, provider });
    expect(r.pasted).toBe("hi");
  });

  it("corrupt builtin.json warns once and yields no built-in chunks", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gl-"));
    fs.writeFileSync(path.join(dir, "builtin.json"), "{not json");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 2; i++) {
      const r = await selectGuidelines("r", plan, catalog, { builtin: true, sources: [] }, {}, { dir, provider });
      expect(r.builtin).toEqual([]);
    }
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

it("non-array builtin.json yields no built-in chunks", async () => {
  const dir = mk({ "builtin.json": {} });
  const r = await selectGuidelines("r", plan, catalog, { builtin: true, sources: [] }, {}, { dir, provider });
  expect(r.builtin).toEqual([]);
});

it("hasAnyGuidelines", () => {
  expect(hasAnyGuidelines({ builtin: [], retrieved: [] })).toBe(false);
  expect(hasAnyGuidelines({ builtin: [], retrieved: [], pasted: "x" })).toBe(true);
});
