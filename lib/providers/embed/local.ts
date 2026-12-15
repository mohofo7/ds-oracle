import type { EmbeddingProvider } from "../types";

type Extractor = (texts: string[], opts: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

const KNOWN_DIMS: Record<string, number> = { "Xenova/all-MiniLM-L6-v2": 384, "Xenova/bge-small-en-v1.5": 384 };

/** Runs in-process with @huggingface/transformers. No key, model downloads once to the HF cache. */
export function createLocalEmbedding(opts: { model: string }): EmbeddingProvider {
  let extractor: Promise<Extractor> | undefined;
  const load = () =>
    (extractor ??= import("@huggingface/transformers").then(
      ({ pipeline }) => pipeline("feature-extraction", opts.model, { dtype: "fp32" }) as unknown as Promise<Extractor>,
    ));

  const provider: EmbeddingProvider = {
    id: `local:${opts.model}`,
    dimensions: KNOWN_DIMS[opts.model] ?? 0,
    async embed(texts) {
      if (texts.length === 0) return [];
      const out = (await (await load())(texts, { pooling: "mean", normalize: true })).tolist();
      provider.dimensions = out[0].length;
      return out;
    },
  };
  return provider;
}
