import { getEmbeddingProvider } from "../providers";
import { createRetriever, type Retriever } from "../retrieve";

let retriever: Retriever | undefined;

/** Process-wide retriever over data/. Throws ConfigError or IndexMismatchError with a fix-it message. */
export function getRetriever(): Retriever {
  return (retriever ??= createRetriever(getEmbeddingProvider()));
}
