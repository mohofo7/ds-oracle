import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatProvider, ChatRequest } from "@/lib/providers/types";
import { IMAGE_ONLY_REQUEST, imageErrorMessage } from "@/lib/generate/image";

const seen: ChatRequest[] = [];
let fail: Error | null = null;
const plan = { summary: "s", parts: [{ name: "n", purpose: "p", reason: "r", components: ["button"] }] };
const chat: ChatProvider = {
  id: "fake:m",
  async complete(req) {
    seen.push(req);
    if (fail) throw fail;
    return { text: JSON.stringify(plan), json: plan, usage: { inputTokens: 1, outputTokens: 1 } };
  },
  async *stream(req) {
    seen.push(req);
    if (fail) throw fail;
    yield { type: "text", text: "```tsx\nexport default function A() { return null }\n```" };
    yield { type: "done", usage: { inputTokens: 1, outputTokens: 1 } };
  },
};

vi.mock("@/lib/providers", () => ({ getChatProvider: () => chat }));
vi.mock("@/lib/server/library", () => ({
  getLibrary: () => ({
    catalog: { library: "shadcn/ui", commit: "x", id: "shadcn", components: [{ name: "button", title: "Button", description: "", importPath: "@/components/ui/button", exports: ["Button"], subComponents: [], radixPrimitive: null, props: {}, propsSource: "docgen", examples: [], docsUrl: "" }] },
    tokens: { light: {}, dark: {} },
  }),
  searchHintsFor: () => async () => [],
}));
vi.mock("@/lib/server/guidelines", () => ({
  selectGuidelines: async () => ({ builtin: [], retrieved: [] }),
  hasAnyGuidelines: () => false,
}));

const { POST } = await import("./route");

const img = { mediaType: "image/png", data: "QUJDRA==" };
let ip = 0;
const post = (body: unknown) =>
  POST(new Request("http://x/api/generate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ip}` }, body: JSON.stringify(body) }));
const events = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; message?: string });

beforeEach(() => {
  seen.length = 0;
  fail = null;
});
afterEach(() => vi.restoreAllMocks());

it("image-only request streams plan and code, with the image and the default request text", async () => {
  const res = await post({ prompt: "", image: img });
  expect(res.status).toBe(200);
  expect((await events(res)).map((e) => e.type)).toEqual(["plan", "context", "code", "done"]);
  expect(seen[0].messages[0].images).toEqual([img]);
  expect(seen[0].messages[0].content).toContain(IMAGE_ONLY_REQUEST);
});

it("a short prompt without an image is rejected", async () => {
  expect((await post({ prompt: "ab" })).status).toBe(400);
  expect((await post({})).status).toBe(400);
});

it("a bad image type is rejected", async () => {
  expect((await post({ prompt: "a page", image: { ...img, mediaType: "image/svg+xml" } })).status).toBe(400);
});

it("revise sends the image", async () => {
  const res = await post({ prompt: "a page", image: img, revise: { plan, code: "old", feedback: "fix" } });
  await events(res);
  expect(seen[0].messages[0].images).toEqual([img]);
});

it("review never sends the image", async () => {
  const res = await post({ prompt: "a page", image: img, review: { plan, code: "old" } });
  expect((await events(res)).map((e) => e.type)).toEqual(["review"]);
  expect(seen).toHaveLength(0);
});

it("a failed image request adds the vision hint and never logs the image", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  fail = new Error("400 bad");
  const ev = await events(await post({ prompt: "a page", image: img }));
  expect(ev.at(-1)).toEqual({ type: "error", message: imageErrorMessage("fake:m", "400 bad") });
  expect(JSON.stringify(log.mock.calls)).not.toContain(img.data);
});

it("a failed text request keeps the plain message", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fail = new Error("400 bad");
  const ev = await events(await post({ prompt: "a page" }));
  expect(ev.at(-1)).toEqual({ type: "error", message: "400 bad" });
});

it("a hostile brand summary is rejected", async () => {
  const brand = { name: "Acme", hasLogo: false, images: [] as { name: string; label: string }[] };
  const many = Array.from({ length: 9 }, (_, i) => ({ name: `i${i}`, label: "l" }));
  expect((await post({ prompt: "a page", brand: { ...brand, images: many } })).status).toBe(400);
  expect((await post({ prompt: "a page", brand: { ...brand, images: [{ name: "hero", label: "x".repeat(121) }] } })).status).toBe(400);
});

it("a valid brand reaches the generator", async () => {
  await events(await post({ prompt: "a page", brand: { name: "Acme", hasLogo: true, images: [{ name: "hero", label: "team" }] } }));
  expect(seen[1].system).toContain('"@/brand"');
});
