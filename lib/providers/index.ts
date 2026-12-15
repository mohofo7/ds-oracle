import { loadChatConfig, loadEmbedConfig, type ChatConfig, type EmbedConfig } from "../config";
import { createAnthropicChat } from "./chat/anthropic";
import { createOpenAICompatChat } from "./chat/openai-compat";
import { createLocalEmbedding } from "./embed/local";
import { createOpenAICompatEmbedding } from "./embed/openai-compat";
import { createVoyageEmbedding } from "./embed/voyage";
import type { ChatProvider, EmbeddingProvider } from "./types";

export type * from "./types";

// Config is validated in lib/config.ts, so the `!` below are guaranteed there.
export function createChatProvider(c: ChatConfig): ChatProvider {
  switch (c.provider) {
    case "anthropic":
      return createAnthropicChat({ model: c.model, apiKey: c.apiKey!, baseURL: c.baseURL });
    case "openai-compat":
      return createOpenAICompatChat({ model: c.model, baseURL: c.baseURL!, apiKey: c.apiKey });
  }
}

export function createEmbeddingProvider(c: EmbedConfig): EmbeddingProvider {
  switch (c.provider) {
    case "local":
      return createLocalEmbedding({ model: c.model });
    case "openai-compat":
      return createOpenAICompatEmbedding({ model: c.model, baseURL: c.baseURL!, apiKey: c.apiKey });
    case "voyage":
      return createVoyageEmbedding({ model: c.model, apiKey: c.apiKey!, baseURL: c.baseURL });
  }
}

let chat: ChatProvider | undefined;
let embed: EmbeddingProvider | undefined;

/** The configured chat provider, from env. Server-only. */
export const getChatProvider = () => (chat ??= createChatProvider(loadChatConfig()));
/** The configured embedding provider, from env. Server-only. */
export const getEmbeddingProvider = () => (embed ??= createEmbeddingProvider(loadEmbedConfig()));
