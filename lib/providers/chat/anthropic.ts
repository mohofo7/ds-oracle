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

  // Newer models (Claude Sonnet 5.5, for one) reject sampling parameters and forced tool choice with a 400.
  // Learn that from the first rejection and leave them out from then on, so one adapter serves old and new models.
  let noSampling = false;
  let autoToolChoice = false;
  async function send<T>(make: () => Promise<T>): Promise<T> {
    try {
      return await make();
    } catch (e) {
      const msg = e instanceof Anthropic.BadRequestError ? e.message : "";
      if (!noSampling && /temperature|top_p|top_k/.test(msg)) noSampling = true;
      else if (!autoToolChoice && /tool_choice/.test(msg)) autoToolChoice = true;
      else throw e;
      return send(make);
    }
  }

  const systemOf = (req: ChatRequest) =>
    req.jsonSchema && autoToolChoice
      ? [req.system, `Return your result by calling the \`${req.jsonSchema.name}\` tool exactly once.`].filter(Boolean).join("\n\n")
      : req.system;

  const params = (req: ChatRequest) => ({
    model: opts.model,
    max_tokens: req.maxTokens,
    ...(req.temperature !== undefined && !noSampling && { temperature: req.temperature }),
    ...(systemOf(req) && { system: systemOf(req) }),
    messages: req.messages.map(toApi),
    // Structured output: one tool whose input is the JSON we want, forced where the model allows it.
    // With auto choice the system prompt asks for the tool, and a plain JSON reply still parses in completeJson.
    ...(req.jsonSchema && {
      tools: [{ name: req.jsonSchema.name, description: "Return the result.", input_schema: req.jsonSchema.schema as Anthropic.Tool.InputSchema }],
      tool_choice: autoToolChoice ? { type: "auto" as const } : { type: "tool" as const, name: req.jsonSchema.name },
    }),
  });

  return {
    id: `anthropic:${opts.model}`,

    async complete(req): Promise<ChatResult> {
      const msg = await send(() => client.messages.create(params(req)));
      const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const tool = msg.content.find((b) => b.type === "tool_use");
      return {
        text: tool ? JSON.stringify(tool.input) : text,
        json: tool?.input,
        usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      };
    },

    async *stream(req): AsyncIterable<ChatChunk> {
      const events = await send(() => client.messages.create({ ...params(req), stream: true }));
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
