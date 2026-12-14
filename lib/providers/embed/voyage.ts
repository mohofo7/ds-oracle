import type { EmbeddingProvider } from "../types";

const DEFAULT_BASE = "https://api.voyageai.com/v1";

interface VoyageResponse {
  data: { embedding: number[]; index: number }[];
}

/** Voyage AI: the embeddings provider Anthropic recommends. Not OpenAI-compatible (input_type). */
export function createVoyageEmbedding(opts: { model: string; apiKey: string; baseURL?: string }): EmbeddingProvider {
  const provider: EmbeddingProvider = {
    id: `voyage:${opts.model}`,
    dimensions: 0,
    async embed(texts, kind) {
      if (texts.length === 0) return [];
      const res = await fetch(`${opts.baseURL ?? DEFAULT_BASE}/embeddings`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify({ model: opts.model, input: texts, input_type: kind }),
      });
      if (!res.ok) throw new Error(`Voyage embeddings failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
      const json = (await res.json()) as VoyageResponse;
      const out = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
      provider.dimensions = out[0].length;
      return out;
    },
  };
  return provider;
}
