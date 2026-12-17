import Anthropic from "@anthropic-ai/sdk";
import type { ChatChunk, ChatMessage, ChatProvider, ChatRequest, ChatResult } from "../types";

/** Image blocks first, then the text: Anthropic recommends images before the question. */
const toApi = ({ role, content, images }: ChatMessage): Anthropic.MessageParam =>
  images?.length
    ? {
        role,
        content: [
          ...images.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mediaType, data: i.data } })),
          { type: "text" as const, text: content },
        ],
      }
    : { role, content };

export function createAnthropicChat(opts: { model: string; apiKey: string; baseURL?: string }): ChatProvider {
  // Explicit baseURL so ambient ANTHROPIC_* env vars never bypass lib/config.ts.
  const client = new Anthropic({ apiKey: opts.apiKey, baseURL: opts.baseURL ?? "https://api.anthropic.com" });

  const params = (req: ChatRequest) => ({
    model: opts.model,
    max_tokens: req.maxTokens,
    ...(req.temperature !== undefined && { temperature: req.temperature }),
    ...(req.system && { system: req.system }),
    messages: req.messages.map(toApi),
    // Structured output: a single forced tool whose input is the JSON we want.
    ...(req.jsonSchema && {
      tools: [{ name: req.jsonSchema.name, description: "Return the result.", input_schema: req.jsonSchema.schema as Anthropic.Tool.InputSchema }],
      tool_choice: { type: "tool" as const, name: req.jsonSchema.name },
    }),
  });

  return {
    id: `anthropic:${opts.model}`,

    async complete(req): Promise<ChatResult> {
      const msg = await client.messages.create(params(req));
      const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const tool = msg.content.find((b) => b.type === "tool_use");
      return {
        text: tool ? JSON.stringify(tool.input) : text,
        json: tool?.input,
        usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      };
    },

    async *stream(req): AsyncIterable<ChatChunk> {
      const events = await client.messages.create({ ...params(req), stream: true });
      let inputTokens = 0;
      let outputTokens = 0;
      for await (const ev of events) {
        if (ev.type === "message_start") inputTokens = ev.message.usage.input_tokens;
        else if (ev.type === "message_delta") outputTokens = ev.usage.output_tokens;
        else if (ev.type === "content_block_delta") {
          if (ev.delta.type === "text_delta") yield { type: "text", text: ev.delta.text };
          else if (ev.delta.type === "input_json_delta") yield { type: "text", text: ev.delta.partial_json };
        }
      }
      yield { type: "done", usage: { inputTokens, outputTokens } };
    },
  };
}
