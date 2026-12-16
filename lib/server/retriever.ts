import type { LibraryId } from "../libraries";
import { getEmbeddingProvider } from "../providers";
import { createRetriever, dataDirOf, type Retriever } from "../retrieve";

const retrievers = new Map<LibraryId, Retriever>();

/** Process-wide retriever over data/<library>/. Throws ConfigError or IndexMismatchError with a fix-it message. */
export function getRetriever(id: LibraryId = "shadcn"): Retriever {
  let r = retrievers.get(id);
  if (!r) retrievers.set(id, (r = createRetriever(getEmbeddingProvider(), dataDirOf(id))));
  return r;
}
