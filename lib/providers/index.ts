import { loadChatConfigs, loadEmbedConfig, type ChatConfig, type EmbedConfig } from "../config";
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

let chats: ChatProvider[] | undefined;
let embed: EmbeddingProvider | undefined;

/** Every configured chat provider, default first. Server-only. */
export const getChatProviders = () => (chats ??= loadChatConfigs().map(createChatProvider));
/** A configured chat provider by id, or the default. Unknown ids get the default. Server-only. */
export const getChatProvider = (id?: string) => {
  const all = getChatProviders();
  return all.find((p) => p.id === id) ?? all[0];
};
/** The configured embedding provider, from env. Server-only. */
export const getEmbeddingProvider = () => (embed ??= createEmbeddingProvider(loadEmbedConfig()));
