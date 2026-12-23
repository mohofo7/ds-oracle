// Fake OpenAI-compatible server for the e2e test and local smoke runs. Not a model:
// embeddings are hashed bag-of-words; chat returns a fixed plan and a fixed component, whose first
// draft has a lint error that the repair turn fixes.
// Usage: node tests/e2e/mock-llm.mjs [port]   then point CHAT_/EMBED_BASE_URL at http://127.0.0.1:<port>/v1
import http from "node:http";

const port = Number(process.argv[2] ?? 4010);

const vec = (t) => {
  const v = new Array(64).fill(0);
  for (const w of t.toLowerCase().match(/[a-z]+/g) ?? []) {
    let h = 0;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % 64] += 1;
  }
  return v;
};

const PLAN = {
  summary: "A card with a form and a button",
  parts: [
    { name: "Container", purpose: "Group the content", reason: "Cards frame content", components: ["card"] },
    { name: "Form", purpose: "Collect a name", reason: "Labelled input", components: ["input", "label"] },
    { name: "Action", purpose: "Submit", reason: "Primary action", components: ["button"] },
  ],
};

export const CODE = `import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function Profile() {
  const [name, setName] = useState("Ada")
  return (
    <Card className="mx-auto mt-8 max-w-sm">
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>Hello, {name}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </CardContent>
      <CardFooter>
        <Button>Save</Button>
      </CardFooter>
    </Card>
  )
}`;

export const MANTINE_CODE = `import { useState } from "react"
import { Button, Card, Stack, Text, TextInput, Title } from "@mantine/core"

export default function Profile() {
  const [name, setName] = useState("Ada")
  return (
    <Card withBorder maw={360} mx="auto" mt="xl">
      <Stack gap="sm">
        <Title order={2}>Profile</Title>
        <Text c="gray.7">Hello, {name}</Text>
        <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <Button color="blue.8">Save</Button>
      </Stack>
    </Card>
  )
}`;
const MANTINE_DRAFT = MANTINE_CODE.replace("<Button", '<Text c="#ff0000">Unsaved</Text>\n        <Button');

// The first draft breaks the no-raw-color rule, so the repair loop has something to fix.
const DRAFT = CODE.replace("<CardFooter>", '<CardFooter className="gap-2">\n        <p className="text-red-500">Unsaved</p>');

// A screen with states. In the draft only the error state has a problem (a button without a name), so it takes a check of every state to find it.
const STATES_CODE = `import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

export default function Orders({ state = "ready" }: { state?: "ready" | "loading" | "empty" | "error" }) {
  return (
    <div className="grid gap-4 p-6">
      <h1>Orders</h1>
      {state === "ready" && <p>Order 1001</p>}
      {state === "loading" && <div role="status"><span className="sr-only">Loading orders</span><Skeleton className="h-6 w-40" /></div>}
      {state === "empty" && <p>No orders yet</p>}
      {state === "error" && <Alert><AlertTitle>Orders did not load</AlertTitle><Button aria-label="Try again">Try again</Button></Alert>}
    </div>
  )
}`;
const STATES_DRAFT = STATES_CODE.replace('<Button aria-label="Try again">Try again</Button>', "<Button></Button>");

// Code for the uploaded components of the "your components" test. The first draft uses a color the library doesn't have.
const OWN_CODE = `import { Tag } from "@acme/ui/tag"
import Panel from "@acme/ui/panel"

export default function Orders() {
  return (
    <Panel heading="Orders">
      <Tag tone="late">Overdue</Tag>
      <p className="text-brand-500">Total 3</p>
    </Panel>
  )
}`;
const OWN_DRAFT = OWN_CODE.replace("text-brand-500", "text-red-500").replace('tone="late"', 'tone="huge"');

const usage = { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 };

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const b = JSON.parse(body || "{}");
      if (req.url.endsWith("/models")) return res.end(JSON.stringify({ data: [{ id: "mock" }] }));
      if (req.url.endsWith("/embeddings")) {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ data: b.input.map((t, index) => ({ index, embedding: vec(t) })) }));
      }
      const structured = Boolean(b.response_format);
      if (b.response_format?.json_schema?.name === "guideline_review") {
        const reviewed = b.messages?.at(-1)?.content ?? "";
        const findings = reviewed.includes(">Save<") ? [{ guideline: "builtin/ux-button-verb", line: 1, message: "Button text should say what it does" }] : [];
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 0, model: b.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ findings }) } }], usage }));
      }
      const last = b.messages?.at(-1)?.content ?? "";
      // A scoped follow-up gets exactly what it asked for; anything else gets the draft until repaired.
      const mantine = (b.messages?.[0]?.content ?? "").includes("Mantine");
      let code = last.includes("Validation found") ? (mantine ? MANTINE_CODE : CODE) : mantine ? MANTINE_DRAFT : DRAFT;
      if (last.includes("Validation found") && last.includes("ux-button-verb")) code = code.replace(">Save<", ">Save profile<");
      if (/Change only these elements[\s\S]*@Button:\d+[\s\S]*Rename it to Update/.test(last)) code = CODE.replace(">Save<", ">Update<");
      if ((b.messages?.[0]?.content ?? "").includes("only prop is the optional `state`")) code = last.includes("In the error state: button-name") ? STATES_CODE : STATES_DRAFT;
      if ((b.messages?.[0]?.content ?? "").includes('from "@acme/ui/')) code = last.includes("Validation found") ? OWN_CODE : OWN_DRAFT;
      // Lets a test tell the drafts of "Compare 3 layouts" apart.
      const layout = /Layout direction for this version: (\w+)/.exec(last)?.[1];
      if (layout) code = code.replace(">Profile<", `>Profile ${layout}<`);
      // Lets a test see which configured model answered.
      if (b.model !== "mock") code = code.replace(">Profile<", `>Profile (${b.model})<`);
      const own = (b.messages?.[0]?.content ?? "").includes("- tag: ");
      const plan = own ? { ...PLAN, parts: [{ name: "List", purpose: "Show orders", reason: "Their own parts", components: ["tag", "panel"] }] } : PLAN;
      const text = structured ? JSON.stringify(plan) : "```tsx\n" + code + "\n```";
      if (!b.stream) {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 0, model: b.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: text } }], usage }));
      }
      res.setHeader("content-type", "text/event-stream");
      for (let i = 0; i < text.length; i += 40) {
        res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: b.model, choices: [{ index: 0, delta: { content: text.slice(i, i + 40) }, finish_reason: null }] })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: b.model, choices: [], usage })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`mock-llm on http://127.0.0.1:${port}/v1`));
