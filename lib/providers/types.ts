export interface EmbeddingProvider {
  /** e.g. "local:Xenova/all-MiniLM-L6-v2". Stored in the index to detect mismatches. */
  id: string;
  /** Vector length. 0 means unknown until the first embed() call. */
  dimensions: number;
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
}

export type ImageMediaType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";
/** An image sent with a message: base64 data without a data: prefix. */
export interface ChatImage {
  mediaType: ImageMediaType;
  data: string;
}

export type ChatMessage = { role: "user" | "assistant"; content: string; images?: ChatImage[] };

export interface JsonSchemaSpec {
  name: string;
  schema: Record<string, unknown>;
}

export interface ChatRequest {
  system?: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  /** Ask for structured output. The provider uses tool calling / json_schema when it can. */
  jsonSchema?: JsonSchemaSpec;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResult {
  text: string;
  /** Parsed JSON when jsonSchema was requested and the provider returned it natively. */
  json?: unknown;
  usage: Usage;
}

export type ChatChunk = { type: "text"; text: string } | { type: "done"; usage: Usage };

export interface ChatProvider {
  /** e.g. "openai-compat:llama3.1" */
  id: string;
  complete(req: ChatRequest): Promise<ChatResult>;
  stream(req: ChatRequest): AsyncIterable<ChatChunk>;
}
