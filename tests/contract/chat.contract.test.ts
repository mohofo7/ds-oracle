import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { z } from "zod";
import { createAnthropicChat } from "@/lib/providers/chat/anthropic";
import { createOpenAICompatChat } from "@/lib/providers/chat/openai-compat";
import { completeJson, StructuredOutputError } from "@/lib/providers/structured";
import type { ChatChunk, ChatProvider } from "@/lib/providers/types";
import { anthropicHandlers, newScript, openAIChatHandlers, type Script } from "./mock-http";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const KEY = "sk-test-key";

interface Adapter {
  name: string;
  /** The API's shape of a user message "hi" with one PNG "AAAA". */
  imageContent: unknown;
  make(): ChatProvider;
  handlers(s: Script): Parameters<typeof server.use>;
  authHeader(h: Headers): string | null;
}

const adapters: Adapter[] = [
  {
    name: "anthropic",
    imageContent: [{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, { type: "text", text: "hi" }],
    make: () => createAnthropicChat({ model: "claude-test", apiKey: KEY }),
    handlers: (s) => anthropicHandlers(s),
    authHeader: (h) => h.get("x-api-key") ?? h.get("authorization")?.replace("Bearer ", "") ?? null,
  },
  {
    name: "openai-compat",
    imageContent: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }, { type: "text", text: "hi" }],
    make: () => createOpenAICompatChat({ model: "llama-test", baseURL: "http://llm.test/v1", apiKey: KEY }),
    handlers: (s) => openAIChatHandlers(s, "http://llm.test/v1"),
    authHeader: (h) => h.get("authorization")?.replace("Bearer ", "") ?? null,
  },
];

const Result = z.object({ ok: z.boolean() });

async function collect(it: AsyncIterable<ChatChunk>) {
  const chunks: ChatChunk[] = [];
  for await (const c of it) chunks.push(c);
  return chunks;
}

describe.each(adapters)("ChatProvider contract: $name", (a) => {
  let s: Script;
  let p: ChatProvider;
  beforeEach(() => {
    s = newScript();
    server.use(...a.handlers(s));
    p = a.make();
  });

  it("has a prefixed id", () => {
    expect(p.id.startsWith(`${a.name}:`)).toBe(true);
  });

  it("complete() returns text and usage, and sends system, params and key", async () => {
    const r = await p.complete({ system: "Be brief.", messages: [{ role: "user", content: "hi" }], maxTokens: 50, temperature: 0 });
    expect(r.text).toBe("Hello world");
    expect(r.usage).toEqual({ inputTokens: 11, outputTokens: 7 });
    const req = s.seen[0];
    expect(a.authHeader(req.headers)).toBe(KEY);
    expect(JSON.stringify(req.body)).toContain("Be brief.");
    expect(req.body.max_tokens).toBe(50);
    expect(req.body.temperature).toBe(0);
  });

  it("stream() yields text chunks then done with usage", async () => {
    const chunks = await collect(p.stream({ messages: [{ role: "user", content: "hi" }], maxTokens: 50 }));
    const text = chunks.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
    expect(text).toBe("Hello world");
    expect(chunks.filter((c) => c.type === "text").length).toBeGreaterThan(1);
    expect(chunks.at(-1)).toEqual({ type: "done", usage: { inputTokens: 11, outputTokens: 7 } });
  });

  it("stream() of a structured request yields the JSON text", async () => {
    const chunks = await collect(p.stream({ messages: [{ role: "user", content: "hi" }], maxTokens: 50, jsonSchema: { name: "result", schema: z.toJSONSchema(Result) as Record<string, unknown> } }));
    expect(JSON.parse(chunks.flatMap((c) => (c.type === "text" ? [c.text] : [])).join(""))).toEqual({ ok: true });
  });

  it("completeJson() returns validated data", async () => {
    const r = await completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result);
    expect(r).toMatchObject({ data: { ok: true }, attempts: 1 });
  });

  it("completeJson() retries once with the validation error", async () => {
    s.json = [{ ok: "yes" }, { ok: true }];
    const r = await completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result);
    expect(r.attempts).toBe(2);
    expect(r.usage).toEqual({ inputTokens: 22, outputTokens: 14 });
    expect(JSON.stringify(s.seen[1].body.messages)).toContain("invalid");
  });

  it("completeJson() gives up after one retry", async () => {
    s.json = [{ ok: 1 }, { ok: 2 }, { ok: true }];
    await expect(completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result)).rejects.toThrow(StructuredOutputError);
    expect(s.seen).toHaveLength(2);
  });

  it("sends images before the text, and plain string content without them", async () => {
    await p.complete({ messages: [{ role: "user", content: "hi", images: [{ mediaType: "image/png", data: "AAAA" }] }], maxTokens: 50 });
    await p.complete({ messages: [{ role: "user", content: "hi" }], maxTokens: 50 });
    const msgs = (i: number) => s.seen[i].body.messages as { role: string; content: unknown }[];
    expect(msgs(0).find((m) => m.role === "user")?.content).toEqual(a.imageContent);
    expect(msgs(1).find((m) => m.role === "user")?.content).toBe("hi");
  });

  it("rejects on HTTP errors without leaking the key", async () => {
    s.failWith = 401;
    const err = await p.complete({ messages: [{ role: "user", content: "hi" }], maxTokens: 50 }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).not.toContain(KEY);
  });
});

describe("anthropic on newer models", () => {
  it("drops temperature and forced tool choice after the first 400, and remembers it", async () => {
    const s = newScript();
    s.newerModel = true;
    server.use(...anthropicHandlers(s));
    const p = createAnthropicChat({ model: "claude-new", apiKey: KEY });
    const r = await completeJson(p, { system: "Plan.", messages: [{ role: "user", content: "hi" }], maxTokens: 50, temperature: 0 }, Result);
    expect(r.data).toEqual({ ok: true });
    expect(s.seen).toHaveLength(3); // temperature rejected, forced tool rejected, then OK
    const last = s.seen[2].body;
    expect(last.temperature).toBeUndefined();
    expect(last.tool_choice).toEqual({ type: "auto" });
    expect(JSON.stringify(last.system)).toContain("calling the `result` tool");
    await p.complete({ messages: [{ role: "user", content: "hi" }], maxTokens: 50, temperature: 0 });
    expect(s.seen).toHaveLength(4);
  });
});

describe("openai-compat structured fallback", () => {
  it("falls back to a JSON-only prompt when the server rejects response_format", async () => {
    const s = newScript();
    s.rejectNativeSchema = 400;
    server.use(...openAIChatHandlers(s, "http://llm.test/v1"));
    const p = createOpenAICompatChat({ model: "m", baseURL: "http://llm.test/v1" });
    const r = await completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result);
    expect(r.data).toEqual({ ok: true });
    expect(s.seen[0].body.response_format).toBeDefined();
    expect(s.seen[1].body.response_format).toBeUndefined();
    // Remembered: the next call skips the native attempt.
    await completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result);
    expect(s.seen).toHaveLength(3);
  });
});

describe("openai-compat with images", () => {
  it("a 400 on an image request does not switch later requests off json_schema", async () => {
    const s = newScript();
    s.rejectImages = 400;
    server.use(...openAIChatHandlers(s, "http://llm.test/v1"));
    const p = createOpenAICompatChat({ model: "m", baseURL: "http://llm.test/v1" });
    const img = [{ mediaType: "image/png" as const, data: "AAAA" }];
    await expect(completeJson(p, { messages: [{ role: "user", content: "hi", images: img }], maxTokens: 50 }, Result)).rejects.toThrow();
    const before = s.seen.length;
    await completeJson(p, { messages: [{ role: "user", content: "hi" }], maxTokens: 50 }, Result);
    expect((s.seen[before].body.response_format as { type: string }).type).toBe("json_schema");
  });
});
