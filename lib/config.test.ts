import { describe, expect, it } from "vitest";
import { ConfigError, DEFAULT_LOCAL_EMBED_MODEL, loadChatConfig, loadChatConfigs, loadEmbedConfig } from "./config";

describe("loadChatConfig", () => {
  it("parses anthropic", () => {
    expect(loadChatConfig({ CHAT_MODEL: "m", CHAT_API_KEY: "k" })).toEqual({
      provider: "anthropic", model: "m", apiKey: "k", baseURL: undefined,
    });
  });

  it("requires a key for anthropic and a base URL for openai-compat", () => {
    expect(() => loadChatConfig({ CHAT_MODEL: "m" })).toThrow(/CHAT_API_KEY/);
    expect(() => loadChatConfig({ CHAT_PROVIDER: "openai-compat", CHAT_MODEL: "m" })).toThrow(/CHAT_BASE_URL/);
  });

  it("allows openai-compat without a key (Ollama, LM Studio)", () => {
    const c = loadChatConfig({ CHAT_PROVIDER: "openai-compat", CHAT_MODEL: "llama3.1", CHAT_BASE_URL: "http://localhost:11434/v1" });
    expect(c.apiKey).toBeUndefined();
  });

  it("treats blank values as unset and never echoes secrets", () => {
    try {
      loadChatConfig({ CHAT_PROVIDER: "nope", CHAT_MODEL: "", CHAT_API_KEY: "sk-secret" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect(String(e)).toMatch(/CHAT_MODEL/);
      expect(String(e)).not.toMatch(/sk-secret/);
    }
  });
});

describe("loadEmbedConfig", () => {
  it("defaults to local MiniLM", () => {
    expect(loadEmbedConfig({})).toMatchObject({ provider: "local", model: DEFAULT_LOCAL_EMBED_MODEL });
  });

  it("validates voyage and openai-compat", () => {
    expect(() => loadEmbedConfig({ EMBED_PROVIDER: "voyage", EMBED_MODEL: "voyage-3.5" })).toThrow(/EMBED_API_KEY/);
    expect(() => loadEmbedConfig({ EMBED_PROVIDER: "openai-compat", EMBED_MODEL: "x" })).toThrow(/EMBED_BASE_URL/);
    expect(() => loadEmbedConfig({ EMBED_PROVIDER: "openai-compat", EMBED_BASE_URL: "http://x/v1" })).toThrow(/EMBED_MODEL/);
  });
});

describe("loadChatConfigs", () => {
  it("returns the default provider then numbered extras", () => {
    const cs = loadChatConfigs({
      CHAT_MODEL: "m", CHAT_API_KEY: "k",
      CHAT_3_PROVIDER: "openai-compat", CHAT_3_MODEL: "llama3.1", CHAT_3_BASE_URL: "http://localhost:11434/v1",
    });
    expect(cs.map((c) => `${c.provider}:${c.model}`)).toEqual(["anthropic:m", "openai-compat:llama3.1"]);
  });
  it("names the prefixed variable in errors", () => {
    expect(() => loadChatConfigs({ CHAT_MODEL: "m", CHAT_API_KEY: "k", CHAT_2_PROVIDER: "openai-compat", CHAT_2_MODEL: "x" })).toThrow(/CHAT_2_BASE_URL/);
  });
});
