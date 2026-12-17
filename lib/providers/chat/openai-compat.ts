import OpenAI from "openai";
import type { ChatChunk, ChatMessage, ChatProvider, ChatRequest, ChatResult } from "../types";
import { jsonOnlyInstruction } from "../structured";

type Body = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming;

const toApi = ({ role, content, images }: ChatMessage): OpenAI.Chat.ChatCompletionMessageParam =>
  images?.length && role === "user"
    ? {
        role,
        content: [
          ...images.map((i) => ({ type: "image_url" as const, image_url: { url: `data:${i.mediaType};base64,${i.data}` } })),
          { type: "text" as const, text: content },
        ],
      }
    : { role, content };

export function createOpenAICompatChat(opts: { model: string; baseURL: string; apiKey?: string }): ChatProvider {
  // Local servers (Ollama, LM Studio) need no key, but the SDK insists on one.
  const client = new OpenAI({ apiKey: opts.apiKey || "not-needed", baseURL: opts.baseURL });
  // Flips to false the first time the server rejects response_format; then we use the prompt fallback.
  let nativeSchema = true;

  const body = (req: ChatRequest, native: boolean): Body => {
    let system = req.system ?? "";
    if (req.jsonSchema && !native) system = [system, jsonOnlyInstruction(req.jsonSchema.schema)].filter(Boolean).join("\n\n");
    return {
      model: opts.model,
      max_tokens: req.maxTokens,
      ...(req.temperature !== undefined && { temperature: req.temperature }),
      messages: [...(system ? [{ role: "system" as const, content: system }] : []), ...req.messages.map(toApi)],
      ...(req.jsonSchema && native && {
        response_format: { type: "json_schema" as const, json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema, strict: false } },
      }),
    };
  };

  // Try json_schema once; a 400 means the server doesn't support it.
  async function withFallback<T>(req: ChatRequest, call: (b: Body) => Promise<T>): Promise<T> {
    if (!req.jsonSchema || !nativeSchema) return call(body(req, false));
    try {
      return await call(body(req, true));
    } catch (e) {
      if (!(e instanceof OpenAI.APIError) || e.status !== 400) throw e;
      const res = await call(body(req, false));
      // Only after the fallback works: a 400 for another reason (an image the model can't read) must not stick.
      nativeSchema = false;
      return res;
    }
  }

  return {
    id: `openai-compat:${opts.model}`,

    async complete(req): Promise<ChatResult> {
      const res = await withFallback(req, (b) => client.chat.completions.create(b));
      return {
        text: res.choices[0]?.message.content ?? "",
        usage: { inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
      };
    },

    async *stream(req): AsyncIterable<ChatChunk> {
      const chunks = await withFallback(req, (b) =>
        client.chat.completions.create({ ...b, stream: true, stream_options: { include_usage: true } }),
      );
      let usage = { inputTokens: 0, outputTokens: 0 };
      for await (const c of chunks) {
        const text = c.choices[0]?.delta?.content;
        if (text) yield { type: "text", text };
        if (c.usage) usage = { inputTokens: c.usage.prompt_tokens, outputTokens: c.usage.completion_tokens };
      }
      yield { type: "done", usage };
    },
  };
}
