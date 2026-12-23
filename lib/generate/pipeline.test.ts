import { expect, it } from "vitest";
import type { Catalog, ComponentRecord, Tokens } from "../catalog";
import type { ChatProvider, ChatRequest } from "../providers/types";
import { cleanPlan, generate, repairFeedback, revise, type GenerateEvent } from "./pipeline";

const comp = (name: string, exports: string[]): ComponentRecord => ({
  name, title: name, description: `${name} desc`, importPath: `@/components/ui/${name}`, exports, subComponents: [],
  radixPrimitive: null, props: { [exports[0]]: [{ name: "variant", type: "string", required: false }] }, propsSource: "docgen",
  examples: [{ title: "Usage", code: `<${exports[0]} />` }], docsUrl: "",
});
const catalog: Catalog = { library: "shadcn/ui", commit: "x", components: [comp("button", ["Button"]), comp("card", ["Card"]), comp("input", ["Input"])] };
const tokens: Tokens = { light: { "--primary": "x", "--radius": "1rem" }, dark: {} };

function fakeChat(plan: unknown, code: string) {
  const seen: ChatRequest[] = [];
  const chat: ChatProvider = {
    id: "fake:m",
    async complete(req) {
      seen.push(req);
      return { text: JSON.stringify(plan), json: plan, usage: { inputTokens: 10, outputTokens: 5 } };
    },
    async *stream(req) {
      seen.push(req);
      for (const part of ["```tsx\n", code.slice(0, 10), code.slice(10), "\n```"]) yield { type: "text", text: part };
      yield { type: "done", usage: { inputTokens: 100, outputTokens: 50 } };
    },
  };
  return { chat, seen };
}

it("cleanPlan keeps catalog names, normalizes case and spacing, reports unknowns", () => {
  const r = cleanPlan({ summary: "s", parts: [{ name: "p", purpose: "q", reason: "r", components: ["Button", "modal", "button", " Card "] }] }, catalog);
  expect(r.plan.parts[0].components).toEqual(["button", "card"]);
  expect(r.unknown).toEqual(["modal"]);
});

it("generate plans, sends only planned components to the generator, streams code", async () => {
  const code = `import { Button } from "@/components/ui/button"\nexport default function A() { return <Button>Hi</Button> }`;
  const plan = { summary: "A button", parts: [{ name: "Action", purpose: "Do it", reason: "It's a button", components: ["button"] }] };
  const { chat, seen } = fakeChat(plan, code);
  const events: GenerateEvent[] = [];
  for await (const e of generate("a button", { chat, catalog, tokens, search: async () => ["button", "card"] })) events.push(e);

  expect(events.map((e) => e.type)).toEqual(["plan", "context", "code", "code", "code", "code", "done"]);
  expect(events[1]).toEqual({ type: "context", components: ["button"], guidelines: [] });
  const done = events.at(-1) as Extract<GenerateEvent, { type: "done" }>;
  expect(done.code).toBe(code + "\n");
  expect(done.usage).toEqual({ inputTokens: 110, outputTokens: 55 });

  expect(seen[0].messages[0].content).toContain("Search suggests these may be relevant: button, card");
  expect(seen[0].system).toContain("- input: input desc");
  const genSystem = seen[1].system!;
  expect(genSystem).toContain(`import { Button } from "@/components/ui/button"`);
  expect(genSystem).not.toContain("@/components/ui/card");
  expect(genSystem).toContain("bg-<token>");
  expect(genSystem).toContain("primary");
  expect(genSystem).not.toContain("radius,");
});

it("generate works without search", async () => {
  const { chat, seen } = fakeChat({ summary: "s", parts: [{ name: "n", purpose: "p", reason: "r", components: ["card"] }] }, "x");
  for await (const e of generate("a card", { chat, catalog, tokens })) void e;
  expect(seen[0].messages[0].content).toBe("Request: a card");
});

it("revise sends the previous code and feedback, and streams the new file", async () => {
  const { chat, seen } = fakeChat({}, "export default function B() { return null }");
  const plan = { summary: "s", parts: [{ name: "n", purpose: "p", reason: "r", components: ["card"] }] };
  const events = [];
  for await (const e of revise("a card", plan, "old code", repairFeedback("- [lint] x"), { chat, catalog, tokens })) events.push(e);
  const msgs = seen[0].messages;
  expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  expect(msgs[1].content).toContain("old code");
  expect(msgs[2].content).toContain("- [lint] x");
  expect(seen[0].system).toContain("@/components/ui/card");
  expect(events.map((e) => e.type)).toEqual(["context", "code", "code", "code", "code", "done"]);
  expect(events[0]).toEqual({ type: "context", components: ["card"], guidelines: [] });
  expect(events.at(-1)).toMatchObject({ type: "done", code: "export default function B() { return null }\n" });
});

const gl = { builtin: [{ id: "builtin/ux-one-primary", source: "builtin" as const, page: "ux", heading: "One primary", text: "One primary action.", url: "u" }], retrieved: [] };
const plan1 = { summary: "s", parts: [{ name: "n", purpose: "p", reason: "r", components: ["button"] }] };

it("generate and revise put guidelines in the generator prompt; context lists them", async () => {
  const { chat, seen } = fakeChat(plan1, "x");
  const calls: string[] = [];
  const guidelines = async (r: string) => { calls.push(r); return gl; };
  const events: GenerateEvent[] = [];
  for await (const e of generate("a button", { chat, catalog, tokens, guidelines })) events.push(e);
  expect(events[1]).toEqual({ type: "context", components: ["button"], guidelines: [{ id: "builtin/ux-one-primary", source: "builtin", page: "ux", heading: "One primary", url: "u" }] });
  expect(seen[1].system).toContain("[builtin/ux-one-primary]");
  const rev: { type: string }[] = [];
  for await (const e of revise("a button", plan1, "old", "fix", { chat, catalog, tokens, guidelines })) rev.push(e);
  expect(rev[0]).toMatchObject({ type: "context", guidelines: [{ id: "builtin/ux-one-primary" }] });
  expect(seen[2].system).toContain("[builtin/ux-one-primary]");
  expect(calls).toEqual(["a button", "a button"]);
});

it("no guidelines dep: context has empty guidelines and no section", async () => {
  const { chat, seen } = fakeChat(plan1, "x");
  const events: GenerateEvent[] = [];
  for await (const e of generate("a button", { chat, catalog, tokens })) events.push(e);
  expect(events[1]).toMatchObject({ type: "context", guidelines: [] });
  expect(seen[1].system).not.toContain("Design guidelines");
});

it("a failing guidelines dep does not fail the turn", async () => {
  const { chat, seen } = fakeChat(plan1, "x");
  for await (const e of generate("a button", { chat, catalog, tokens, guidelines: async () => { throw new Error("boom"); } })) void e;
  expect(seen[1].system).not.toContain("Design guidelines");
});

const img = { mediaType: "image/png" as const, data: "AAAA" };

it("generate with an image sends it to the planner and the generator; without one, neither", async () => {
  const { chat, seen } = fakeChat(plan1, "x");
  for await (const e of generate("a button", { chat, catalog, tokens }, img)) void e;
  expect(seen[0].messages[0].images).toEqual([img]);
  expect(seen[1].messages[0].images).toEqual([img]);
  expect(seen[1].messages[0].content).toContain("attached image");
  const plain = fakeChat(plan1, "x");
  for await (const e of generate("a button", { chat: plain.chat, catalog, tokens })) void e;
  expect(plain.seen[0].messages[0].images).toBeUndefined();
  expect(plain.seen[1].messages[0].images).toBeUndefined();
});

it("revise with an image sends it on the first user message only", async () => {
  const { chat, seen } = fakeChat({}, "x");
  for await (const e of revise("a button", plan1, "old", "fix", { chat, catalog, tokens }, img)) void e;
  expect(seen[0].messages[0].images).toEqual([img]);
  expect(seen[0].messages[0].content).toContain("attached image");
  expect(seen[0].messages[2].images).toBeUndefined();
});

it("generate with a brand sends the @/brand module in the generator system prompt", async () => {
  const plan = { summary: "s", parts: [{ name: "n", purpose: "p", reason: "r", components: ["button"] }] };
  const { chat, seen } = fakeChat(plan, "export default function A() { return null }");
  for await (const _ of generate("a page", { chat, catalog, tokens, brand: { name: "Acme", hasLogo: true, images: [] } })) void _;
  expect(seen[1].system).toContain('"@/brand"');
  expect(seen[0].messages[0].content).toContain("Acme");
});

it("generate with an existing screen sends its code to the planner and the generator, and keeps the components it uses", async () => {
  const source = `import { Input } from "@/components/ui/input"\nimport { Card } from "antd"\nexport default () => <Card>\`\`\`<Input /></Card>`;
  const plan = { summary: "s", parts: [{ name: "p", purpose: "q", reason: "r", components: ["card"] }] };
  const { chat, seen } = fakeChat(plan, "x");
  const events: GenerateEvent[] = [];
  for await (const e of generate("fix it", { chat, catalog, tokens, search: async () => ["button"] }, undefined, source)) events.push(e);

  for (const req of seen) expect(req.messages[0].content).toContain("````\n" + source + "\n````"); // a fence the code can't close
  expect(seen[0].messages[0].content).not.toContain("Search suggests");
  expect(events[1]).toEqual({ type: "context", components: ["card", "input"], guidelines: [] });
  expect(seen[1].system).toContain('"@/components/ui/input"');
});

it("states: generate and revise allow the state components and ask for the state prop; without it neither does", async () => {
  const withSkeleton = { ...catalog, components: [...catalog.components, comp("skeleton", ["Skeleton"])] };
  const plan = { summary: "s", parts: [{ name: "p", purpose: "q", reason: "r", components: ["card"] }] };
  for (const states of [true, undefined]) {
    const { chat, seen } = fakeChat(plan, "x");
    const deps = { chat, catalog: withSkeleton, tokens, states };
    for await (const _ of generate("orders", deps)) void _;
    for await (const _ of revise("orders", plan, "old", "do it", deps)) void _;
    for (const req of seen.slice(1)) {
      expect(req.system!.includes("only prop is the optional `state`")).toBe(!!states);
      expect(req.system!.includes('"@/components/ui/skeleton"')).toBe(!!states);
      expect(req.system!.includes("takes no props")).toBe(!states);
    }
  }
});

it("generate with a variation gives the planner and the generator that layout direction", async () => {
  const plan = { summary: "s", parts: [{ name: "p", purpose: "q", reason: "r", components: ["card"] }] };
  const { chat, seen } = fakeChat(plan, "x");
  for await (const _ of generate("a page", { chat, catalog, tokens }, undefined, undefined, 1)) void _;
  for (const req of seen) expect(req.messages[0].content).toContain("Layout direction for this version: Two regions");
});

it("revise keeps the components the code uses, even when they are not in the plan", async () => {
  const plan = { summary: "s", parts: [{ name: "p", purpose: "q", reason: "r", components: ["card"] }] };
  const { chat, seen } = fakeChat(plan, "x");
  for await (const _ of revise("a page", plan, `import { Input } from "@/components/ui/input"`, "do it", { chat, catalog, tokens })) void _;
  expect(seen[0].system).toContain('"@/components/ui/input"');
});
