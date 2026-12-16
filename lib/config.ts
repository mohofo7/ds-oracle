import { z } from "zod";

export const DEFAULT_LOCAL_EMBED_MODEL = "Xenova/all-MiniLM-L6-v2";

type Env = Record<string, string | undefined>;

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optStr = z.preprocess(blank, z.string().optional());
const optUrl = z.preprocess(blank, z.url().optional());

type Need = (ok: unknown, path: string, message: string) => void;
const needer = (ctx: z.RefinementCtx): Need => (ok, path, message) => {
  if (!ok) ctx.addIssue({ code: "custom", path: [path], message });
};

const chatSchema = z
  .object({
    CHAT_PROVIDER: z.preprocess(blank, z.enum(["anthropic", "openai-compat"]).default("anthropic")),
    CHAT_MODEL: z.preprocess(blank, z.string({ error: "required" })),
    CHAT_BASE_URL: optUrl,
    CHAT_API_KEY: optStr,
  })
  .superRefine((c, ctx) => {
    const need = needer(ctx);
    need(c.CHAT_PROVIDER !== "anthropic" || c.CHAT_API_KEY, "CHAT_API_KEY", "required for anthropic");
    need(c.CHAT_PROVIDER !== "openai-compat" || c.CHAT_BASE_URL, "CHAT_BASE_URL", "required for openai-compat");
  });

const embedSchema = z
  .object({
    EMBED_PROVIDER: z.preprocess(blank, z.enum(["local", "openai-compat", "voyage"]).default("local")),
    EMBED_MODEL: optStr,
    EMBED_BASE_URL: optUrl,
    EMBED_API_KEY: optStr,
  })
  .superRefine((c, ctx) => {
    const need = needer(ctx);
    need(c.EMBED_PROVIDER === "local" || c.EMBED_MODEL, "EMBED_MODEL", `required for ${c.EMBED_PROVIDER}`);
    need(c.EMBED_PROVIDER !== "openai-compat" || c.EMBED_BASE_URL, "EMBED_BASE_URL", "required for openai-compat");
    need(c.EMBED_PROVIDER !== "voyage" || c.EMBED_API_KEY, "EMBED_API_KEY", "required for voyage");
  });

export interface ChatConfig {
  provider: "anthropic" | "openai-compat";
  model: string;
  baseURL?: string;
  apiKey?: string;
}

export interface EmbedConfig {
  provider: "local" | "openai-compat" | "voyage";
  model: string;
  baseURL?: string;
  apiKey?: string;
}

export class ConfigError extends Error {}

function parse<T extends z.ZodType>(s: T, env: Env): z.infer<T> {
  const r = s.safeParse(env);
  if (!r.success) {
    // Name the variable only. Values (keys) are never printed.
    const lines = r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new ConfigError(`Invalid environment configuration:\n${lines.join("\n")}\nSee .env.example.`);
  }
  return r.data;
}

export function loadChatConfig(env: Env = process.env): ChatConfig {
  const c = parse(chatSchema, env);
  return { provider: c.CHAT_PROVIDER, model: c.CHAT_MODEL, baseURL: c.CHAT_BASE_URL, apiKey: c.CHAT_API_KEY };
}

/** Separate from chat so ingestion and search work without a chat key. */
export function loadEmbedConfig(env: Env = process.env): EmbedConfig {
  const e = parse(embedSchema, env);
  return {
    provider: e.EMBED_PROVIDER,
    model: e.EMBED_MODEL ?? DEFAULT_LOCAL_EMBED_MODEL,
    baseURL: e.EMBED_BASE_URL,
    apiKey: e.EMBED_API_KEY,
  };
}

/** Extra chat providers the UI can switch to: CHAT_2_PROVIDER, CHAT_2_MODEL, ... up to CHAT_5_*. */
export const MAX_CHAT_PROVIDERS = 5;

/** The default chat provider (CHAT_*) followed by any configured extras (CHAT_2_* to CHAT_5_*). */
export function loadChatConfigs(env: Env = process.env): ChatConfig[] {
  const out = [loadChatConfig(env)];
  for (let n = 2; n <= MAX_CHAT_PROVIDERS; n++) {
    const prefix = `CHAT_${n}_`;
    const sub: Env = {};
    for (const [k, v] of Object.entries(env)) if (k.startsWith(prefix)) sub[`CHAT_${k.slice(prefix.length)}`] = v;
    if (!sub.CHAT_PROVIDER && !sub.CHAT_MODEL) continue;
    try {
      out.push(loadChatConfig(sub));
    } catch (e) {
      throw new ConfigError((e as Error).message.replace(/\bCHAT_/g, prefix));
    }
  }
  return out;
}
