import { z } from "zod";
import type { ChatProvider, ChatRequest, Usage } from "./types";

export function jsonOnlyInstruction(schema: Record<string, unknown>): string {
  return `Reply with a single JSON value only: no prose, no code fences. It must match this JSON schema:\n${JSON.stringify(schema)}`;
}

/** Pull JSON out of a reply that may be wrapped in ```json fences or prose. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new SyntaxError("No JSON found in reply");
  }
}

export class StructuredOutputError extends Error {}

/**
 * Structured output through any ChatProvider: native tool calling / json_schema where the
 * adapter supports it, else the adapter's JSON-only prompt. Validated with zod, one retry.
 */
export async function completeJson<T extends z.ZodType>(
  provider: ChatProvider,
  req: Omit<ChatRequest, "jsonSchema">,
  schema: T,
  name = "result",
): Promise<{ data: z.infer<T>; usage: Usage; attempts: number }> {
  const jsonSchema = { name, schema: z.toJSONSchema(schema) as Record<string, unknown> };
  const usage = { inputTokens: 0, outputTokens: 0 };
  let messages = req.messages;
  let lastError = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await provider.complete({ ...req, messages, jsonSchema });
    usage.inputTokens += res.usage.inputTokens;
    usage.outputTokens += res.usage.outputTokens;
    try {
      const raw = res.json !== undefined ? res.json : extractJson(res.text);
      const parsed = schema.safeParse(raw);
      if (parsed.success) return { data: parsed.data, usage, attempts: attempt };
      lastError = z.prettifyError(parsed.error);
    } catch (e) {
      lastError = (e as Error).message;
    }
    messages = [
      ...req.messages,
      { role: "assistant", content: res.text || "(empty)" },
      { role: "user", content: `That reply was invalid:\n${lastError}\nReply again with corrected JSON only.` },
    ];
  }
  throw new StructuredOutputError(`Structured output failed after retry: ${lastError}`);
}
