import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { createLocalEmbedding } from "@/lib/providers/embed/local";
import { createOpenAICompatEmbedding } from "@/lib/providers/embed/openai-compat";
import { createVoyageEmbedding } from "@/lib/providers/embed/voyage";
import type { EmbeddingProvider } from "@/lib/providers/types";
import { fakeVector, newScript, openAIEmbedHandlers, voyageHandlers, type Script } from "./mock-http";

// The local adapter makes no HTTP calls at inference time; stub the transformers pipeline instead.
vi.mock("@huggingface/transformers", () => ({
  env: {},
  pipeline: async () => async (texts: string[]) => ({ tolist: () => texts.map((t) => fakeVector(t, 8)) }),
}));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

interface Adapter {
  name: string;
  make(): EmbeddingProvider;
  handlers(s: Script): Parameters<typeof server.use>;
  http: boolean;
}

const adapters: Adapter[] = [
  { name: "local", make: () => createLocalEmbedding({ model: "test/model" }), handlers: () => [], http: false },
  {
    name: "openai-compat",
    make: () => createOpenAICompatEmbedding({ model: "embed-test", baseURL: "http://embed.test/v1", apiKey: "k" }),
    handlers: (s) => openAIEmbedHandlers(s, "http://embed.test/v1"),
    http: true,
  },
  {
    name: "voyage",
    make: () => createVoyageEmbedding({ model: "voyage-test", apiKey: "k" }),
    handlers: (s) => voyageHandlers(s),
    http: true,
  },
];

describe.each(adapters)("EmbeddingProvider contract: $name", (a) => {
  let s: Script;
  let p: EmbeddingProvider;
  beforeEach(() => {
    s = newScript();
    server.use(...a.handlers(s));
    p = a.make();
  });

  it("has a prefixed id", () => {
    expect(p.id.startsWith(`${a.name}:`)).toBe(true);
  });

  it("returns one vector per input, in input order, and sets dimensions", async () => {
    const texts = ["button", "dialog", "a longer text about cards"];
    const out = await p.embed(texts, "document");
    expect(out).toEqual(texts.map((t) => fakeVector(t, 8)));
    expect(p.dimensions).toBe(8);
  });

  it("returns [] for no input without calling out", async () => {
    expect(await p.embed([], "query")).toEqual([]);
    expect(s.seen).toHaveLength(0);
  });

  it.runIf(a.http)("rejects on HTTP errors", async () => {
    s.failWith = 401;
    await expect(p.embed(["x"], "query")).rejects.toThrow();
  });
});

it("voyage sends input_type for document vs query", async () => {
  const s = newScript();
  server.use(...voyageHandlers(s));
  const p = createVoyageEmbedding({ model: "voyage-test", apiKey: "k" });
  await p.embed(["a"], "document");
  await p.embed(["b"], "query");
  expect(s.seen.map((r) => r.body.input_type)).toEqual(["document", "query"]);
  expect(s.seen[0].headers.get("authorization")).toBe("Bearer k");
});
