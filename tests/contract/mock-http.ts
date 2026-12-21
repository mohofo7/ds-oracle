import { http, HttpResponse } from "msw";

/**
 * What the fake model "says". `json` is returned when the request asks for structured output;
 * a queue lets one test make the first structured reply invalid.
 */
export interface Script {
  text: string;
  json: unknown[];
  usage: { input: number; output: number };
  /** Requests seen, for assertions. */
  seen: { url: string; headers: Headers; body: Record<string, unknown> }[];
  /** Status to fail with when the request uses native structured output (openai-compat fallback test). */
  rejectNativeSchema?: number;
  failWith?: number;
  /** Status to fail with when a message carries an image (a model without vision). */
  rejectImages?: number;
  /** Anthropic: answer 400 to temperature and to forced tool choice, as Claude Sonnet 5.5 does. */
  newerModel?: boolean;
}

export const newScript = (): Script => ({ text: "Hello world", json: [{ ok: true }], usage: { input: 11, output: 7 }, seen: [] });

const sse = (events: { event?: string; data: unknown }[]) =>
  new HttpResponse(
    events.map((e) => `${e.event ? `event: ${e.event}\n` : ""}data: ${typeof e.data === "string" ? e.data : JSON.stringify(e.data)}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } },
  );

const nextJson = (s: Script) => JSON.stringify(s.json.length > 1 ? s.json.shift() : s.json[0]);
const halves = (t: string) => [t.slice(0, Math.ceil(t.length / 2)), t.slice(Math.ceil(t.length / 2))];

async function record(s: Script, request: Request) {
  const body = (await request.json()) as Record<string, unknown>;
  s.seen.push({ url: request.url, headers: request.headers, body });
  return body;
}

export function anthropicHandlers(s: Script, base = "https://api.anthropic.com") {
  return [
    http.post(`${base}/v1/messages`, async ({ request }) => {
      const body = await record(s, request);
      if (s.failWith) return HttpResponse.json({ type: "error", error: { type: "authentication_error", message: "bad key" } }, { status: s.failWith });
      const badRequest = (message: string) => HttpResponse.json({ type: "error", error: { type: "invalid_request_error", message } }, { status: 400 });
      if (s.newerModel && body.temperature !== undefined) return badRequest("temperature: Extra inputs are not permitted");
      if (s.newerModel && (body.tool_choice as { type?: string } | undefined)?.type === "tool") return badRequest('tool_choice: type "tool" and "any" are not supported for this model.');
      const structured = Boolean(body.tool_choice);
      const tool = (body.tool_choice as { name?: string } | undefined)?.name ?? (body.tools as { name: string }[] | undefined)?.[0]?.name;
      const out = structured ? nextJson(s) : s.text;
      const usage = { input_tokens: s.usage.input, output_tokens: s.usage.output };
      if (!body.stream) {
        const content = structured
          ? [{ type: "tool_use", id: "toolu_1", name: tool, input: JSON.parse(out) }]
          : [{ type: "text", text: out }];
        return HttpResponse.json({ id: "msg_1", type: "message", role: "assistant", model: body.model, content, stop_reason: "end_turn", stop_sequence: null, usage });
      }
      const block = structured ? { type: "tool_use", id: "toolu_1", name: tool, input: {} } : { type: "text", text: "" };
      const delta = (t: string) => (structured ? { type: "input_json_delta", partial_json: t } : { type: "text_delta", text: t });
      return sse([
        { event: "message_start", data: { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: s.usage.input, output_tokens: 1 } } } },
        { event: "content_block_start", data: { type: "content_block_start", index: 0, content_block: block } },
        ...halves(out).map((t) => ({ event: "content_block_delta", data: { type: "content_block_delta", index: 0, delta: delta(t) } })),
        { event: "content_block_stop", data: { type: "content_block_stop", index: 0 } },
        { event: "message_delta", data: { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: s.usage.output } } },
        { event: "message_stop", data: { type: "message_stop" } },
      ]);
    }),
  ];
}

export function openAIChatHandlers(s: Script, base: string) {
  return [
    http.post(`${base}/chat/completions`, async ({ request }) => {
      const body = await record(s, request);
      if (s.failWith) return HttpResponse.json({ error: { message: "bad key" } }, { status: s.failWith });
      if (s.rejectImages && JSON.stringify(body.messages).includes('"image_url"')) return HttpResponse.json({ error: { message: "image input not supported" } }, { status: s.rejectImages });
      if (body.response_format && s.rejectNativeSchema) return HttpResponse.json({ error: { message: "response_format not supported" } }, { status: s.rejectNativeSchema });
      const messages = body.messages as { role: string; content: string }[];
      const structured = Boolean(body.response_format) || messages.some((m) => m.role === "system" && m.content.includes("JSON schema"));
      const out = structured ? nextJson(s) : s.text;
      const usage = { prompt_tokens: s.usage.input, completion_tokens: s.usage.output, total_tokens: s.usage.input + s.usage.output };
      if (!body.stream) {
        return HttpResponse.json({ id: "c1", object: "chat.completion", created: 0, model: body.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: out } }], usage });
      }
      const chunk = (delta: object, extra: object = {}) => ({ id: "c1", object: "chat.completion.chunk", created: 0, model: body.model, choices: [{ index: 0, delta, finish_reason: null }], ...extra });
      return sse([
        ...halves(out).map((t) => ({ data: chunk({ content: t }) })),
        { data: { ...chunk({}), choices: [], usage } },
        { data: "[DONE]" },
      ]);
    }),
  ];
}

const fakeVector = (text: string, dims: number) => Array.from({ length: dims }, (_, i) => ((text.charCodeAt(i % text.length) + i) % 17) / 17);

export function openAIEmbedHandlers(s: Script, base: string, dims = 8) {
  return [
    http.post(`${base}/embeddings`, async ({ request }) => {
      const body = await record(s, request);
      if (s.failWith) return HttpResponse.json({ error: { message: "bad key" } }, { status: s.failWith });
      const input = body.input as string[];
      // Reverse order on purpose: adapters must sort by index.
      const data = input.map((t, index) => ({ object: "embedding", index, embedding: fakeVector(t, dims) })).reverse();
      return HttpResponse.json({ object: "list", data, model: body.model, usage: { prompt_tokens: 1, total_tokens: 1 } });
    }),
  ];
}

export function voyageHandlers(s: Script, base = "https://api.voyageai.com/v1", dims = 8) {
  return [
    http.post(`${base}/embeddings`, async ({ request }) => {
      const body = await record(s, request);
      if (s.failWith) return HttpResponse.json({ detail: "bad key" }, { status: s.failWith });
      const input = body.input as string[];
      const data = input.map((t, index) => ({ object: "embedding", index, embedding: fakeVector(t, dims) })).reverse();
      return HttpResponse.json({ object: "list", data, model: body.model, usage: { total_tokens: 1 } });
    }),
  ];
}

export { fakeVector };
