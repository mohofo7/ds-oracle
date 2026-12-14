import OpenAI from "openai";
import type { EmbeddingProvider } from "../types";

const KNOWN_DIMS: Record<string, number> = {
  "text-embedding-3-small": 1536,
  "text-embedding-3-large": 3072,
  "nomic-embed-text": 768,
};

/** POST {baseURL}/embeddings. OpenAI, Ollama, LM Studio, vLLM and other compatible servers. */
export function createOpenAICompatEmbedding(opts: { model: string; baseURL: string; apiKey?: string }): EmbeddingProvider {
  const client = new OpenAI({ apiKey: opts.apiKey || "not-needed", baseURL: opts.baseURL });
  const provider: EmbeddingProvider = {
    id: `openai-compat:${opts.model}`,
    dimensions: KNOWN_DIMS[opts.model] ?? 0,
    // shortcut: ignores `kind`; models that want query/document prefixes (e.g. nomic) lose a little recall. Add per-model prefixes if it matters.
    async embed(texts) {
      if (texts.length === 0) return [];
      const res = await client.embeddings.create({ model: opts.model, input: texts, encoding_format: "float" });
      const out = [...res.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
      provider.dimensions = out[0].length;
      return out;
    },
  };
  return provider;
}
