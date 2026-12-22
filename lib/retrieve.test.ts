import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalog, ComponentRecord, VectorIndex } from "./catalog";
import type { EmbeddingProvider } from "./providers/types";
import { clauses, cosine, coUsage, createRetriever, IndexMismatchError, NAME_BOOST, nameBoosts, RELATED_WEIGHT, search } from "./retrieve";

const comp = (name: string): ComponentRecord => ({
  name, title: name, description: "", importPath: `@/components/ui/${name}`, exports: [], subComponents: [],
  radixPrimitive: null, props: {}, propsSource: "docgen", examples: [], docsUrl: "",
});
const catalog: Catalog = { library: "t", commit: "x", components: ["alert", "dialog", "alert-dialog", "tabs", "input"].map(comp) };
const index: VectorIndex = {
  provider: { id: "fake:m", dimensions: 2 },
  items: [
    { name: "alert", vector: [1, 0] },
    { name: "dialog", vector: [0.9, 0.1] },
    { name: "alert-dialog", vector: [0, 1] },
    { name: "tabs", vector: [0.7, 0.7] },
    { name: "input", vector: [-1, 0] },
  ],
};

it("cosine", () => {
  expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
  expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  expect(cosine([0, 0], [1, 0])).toBe(0);
});

describe("nameBoosts", () => {
  it("matches whole words, kebab, PascalCase and plurals", () => {
    expect([...nameBoosts("a form with two inputs", catalog.components).keys()]).toEqual(["input"]);
    expect([...nameBoosts("use an AlertDialog", catalog.components).keys()].sort()).toEqual(["alert", "alert-dialog", "dialog"]);
    expect(nameBoosts("settings with tab navigation", catalog.components).has("tabs")).toBe(false);
    expect(nameBoosts("alerting", catalog.components).size).toBe(0);
  });
  it("halves names inside a longer matched name", () => {
    const b = nameBoosts("confirm with an alert dialog", catalog.components);
    expect(b.get("alert-dialog")).toBe(NAME_BOOST);
    expect(b.get("alert")).toBe(NAME_BOOST / 2);
  });
});

describe("search", () => {
  it("ranks by cosine without name mentions", () => {
    expect(search("something", [1, 0], index, catalog, 3).map((h) => h.component.name)).toEqual(["alert", "dialog", "tabs"]);
  });
  it("boosts a named component above closer vectors", () => {
    const hits = search("an alert dialog to confirm", [1, 0], index, catalog, 2);
    expect(hits[0].component.name).toBe("alert");
    expect(hits.map((h) => h.component.name)).toContain("dialog");
    const ad = search("an alert dialog to confirm", [1, 0], index, catalog, 5).find((h) => h.component.name === "alert-dialog")!;
    expect(ad.score).toBeCloseTo(ad.cosine + NAME_BOOST);
  });
});

describe("clauses", () => {
  it("splits a page request into its parts", () => {
    expect(clauses("Login screen with email and password fields, a sign in button")).toEqual(["Login screen", "email", "password fields", "a sign in button"]);
    expect(clauses("tabs")).toEqual(["tabs"]);
  });
});

describe("related components", () => {
  const withExamples: Catalog = {
    ...catalog,
    components: catalog.components.map((c) => ({
      ...c,
      exports: [c.name === "alert-dialog" ? "AlertDialog" : c.name[0].toUpperCase() + c.name.slice(1)],
      examples: c.name === "alert" ? [{ title: "a", code: "<Alert><Input /></Alert>" }, { title: "b", code: "<Alert />" }] : [],
    })),
  };
  it("counts the share of a component's examples that use another", () => {
    expect(coUsage(withExamples).get("alert")?.get("input")).toBeCloseTo(0.5);
    expect(coUsage(withExamples).get("input")?.size).toBe(0);
  });
  it("lifts a component a top hit's examples use", () => {
    const plain = search("something", [1, 0], index, catalog, 5).find((h) => h.component.name === "input")!;
    const lifted = search("something", [1, 0], index, withExamples, 5).find((h) => h.component.name === "input")!;
    expect(plain.related).toBe(0);
    expect(lifted.related).toBeCloseTo(RELATED_WEIGHT * 0.5 * 1);
    expect(lifted.score).toBeCloseTo(lifted.cosine + lifted.related);
  });
  it("blends the whole-query cosine with the best clause", () => {
    const hit = search("x", [1, 0], index, catalog, 5, [[0, 1], [-1, 0]]).find((h) => h.component.name === "alert-dialog")!;
    expect(hit.cosine).toBeCloseTo((0 + 1) / 2);
  });
});

describe("createRetriever", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "idx-"));
  fs.writeFileSync(path.join(dir, "components.json"), JSON.stringify(catalog));
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(index));
  const provider = (id: string, dimensions: number): EmbeddingProvider => ({ id, dimensions, embed: async () => [[0, 1]] });

  it("searches with the provider's query vector", async () => {
    const r = createRetriever(provider("fake:m", 2), dir);
    expect((await r.search("x", 1))[0].component.name).toBe("alert-dialog");
  });
  it("fails with a run-ingest message on provider or dimension mismatch", () => {
    expect(() => createRetriever(provider("other:m", 2), dir)).toThrow(/Run pnpm ingest/);
    expect(() => createRetriever(provider("fake:m", 3), dir)).toThrow(IndexMismatchError);
    expect(() => createRetriever(provider("fake:m", 2), "/nonexistent")).toThrow(/missing. Run pnpm ingest/);
  });
});
