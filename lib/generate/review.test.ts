import { expect, it } from "vitest";
import type { ChatProvider, ChatRequest } from "../providers/types";
import { isMechanical } from "../validate/problems";
import { MAX_FINDINGS, MAX_MESSAGE, reviewCode } from "./review";

const chunk = (id: string) => ({ id, source: "builtin" as const, page: "p", heading: "h", text: "t", url: "" });
const active = { builtin: [chunk("builtin/ux-a"), chunk("builtin/ux-b")], retrieved: [] };
const fake = (reply: (n: number) => unknown) => {
  const seen: ChatRequest[] = [];
  const chat: ChatProvider = {
    id: "f",
    async complete(req) {
      seen.push(req);
      const v = reply(seen.length);
      return { text: JSON.stringify(v), json: v, usage: { inputTokens: 3, outputTokens: 2 } };
    },
    async *stream() {},
  };
  return { chat, seen };
};

it("drops unknown ids and caps at 5, source guidelines", async () => {
  const f = { guideline: "builtin/ux-a", line: 2, message: "m" };
  const { chat } = fake(() => ({ findings: [{ guideline: "nope/x", message: "x" }, ...Array(7).fill(f)] }));
  const r = await reviewCode("code", "req", active, chat);
  expect(r.problems).toHaveLength(MAX_FINDINGS);
  expect(r.problems[0]).toEqual({ source: "guidelines", guideline: "builtin/ux-a", line: 2, message: "builtin/ux-a: m" });
  expect(r.usage.inputTokens).toBeGreaterThan(0);
});

it("pasted guidelines are citable as 'pasted'", async () => {
  const { chat } = fake(() => ({ findings: [{ guideline: "pasted", message: "m" }] }));
  const r = await reviewCode("code", "req", { builtin: [], retrieved: [], pasted: "rule" }, chat);
  expect(r.problems).toHaveLength(1);
});

it("pasted text is fenced in the review prompt, even with backticks inside", async () => {
  const { chat, seen } = fake(() => ({ findings: [] }));
  await reviewCode("c", "r", { builtin: [], retrieved: [], pasted: "rule ```x``` end" }, chat);
  expect(seen[0].system).toContain("````\nrule ```x``` end\n````");
});

it("caps each finding message so repair feedback stays small", async () => {
  const { chat } = fake(() => ({ findings: [{ guideline: "builtin/ux-a", message: "m".repeat(1000) }] }));
  const r = await reviewCode("c", "r", active, chat);
  expect(r.problems[0].message).toHaveLength("builtin/ux-a: ".length + MAX_MESSAGE);
});

it("no active guidelines: no call", async () => {
  const { chat, seen } = fake(() => ({ findings: [] }));
  expect((await reviewCode("c", "r", { builtin: [], retrieved: [] }, chat)).problems).toEqual([]);
  expect(seen).toHaveLength(0);
});

it("throwing or invalid replies give no problems", async () => {
  const bad: ChatProvider = { id: "b", async complete() { throw new Error("boom"); }, async *stream() {} };
  expect((await reviewCode("c", "r", active, bad)).problems).toEqual([]);
  const { chat } = fake(() => ({ nope: 1 }));
  expect((await reviewCode("c", "r", active, chat)).problems).toEqual([]);
});

it("passes the user's later instructions and tells the reviewer not to report them", async () => {
  const { chat, seen } = fake(() => ({ findings: [] }));
  await reviewCode("c", "r", active, chat, ["Rename the button to Update"]);
  expect(seen[0].messages[0].content).toContain("Later instructions from the user, oldest first:\n- Rename the button to Update");
  expect(seen[0].system).toMatch(/never report something the user explicitly asked for/);
  await reviewCode("c", "r", active, chat);
  expect(seen[1].messages[0].content).not.toContain("Later instructions");
});

it("system prompt: clear violations only, ignore visual style; uses guideline_review", async () => {
  const { chat, seen } = fake(() => ({ findings: [] }));
  await reviewCode("c", "r", active, chat);
  expect(seen[0].system).toMatch(/only clear violations/i);
  expect(seen[0].system).toMatch(/ignore visual style/i);
  expect(seen[0].jsonSchema?.name).toBe("guideline_review");
  expect(seen[0].temperature).toBe(0);
  expect(seen[0].maxTokens).toBe(1500);
});

it("isMechanical", () => {
  expect(isMechanical({ source: "lint", message: "" })).toBe(true);
  expect(isMechanical({ source: "ux", message: "" })).toBe(false);
  expect(isMechanical({ source: "guidelines", message: "" })).toBe(false);
});
