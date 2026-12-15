/**
 * pnpm providers:check: one real call to each configured provider, printed as OK/FAIL with latency.
 * Exit code 1 if any check fails.
 */
import { loadChatConfig, loadEmbedConfig } from "../lib/config";
import { createChatProvider, createEmbeddingProvider } from "../lib/providers";

const secrets = [process.env.CHAT_API_KEY, process.env.EMBED_API_KEY].filter((s): s is string => Boolean(s));
const redact = (msg: string) => secrets.reduce((m, s) => m.split(s).join("***"), msg);

async function check(label: string, fn: () => Promise<string>): Promise<boolean> {
  const t0 = performance.now();
  try {
    const detail = await fn();
    console.log(`OK    ${label}  ${Math.round(performance.now() - t0)} ms  ${detail}`);
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`FAIL  ${label}  ${Math.round(performance.now() - t0)} ms  ${redact(msg).split("\n").join(" ")}`);
    return false;
  }
}

async function main() {
  const results = [
  await check("chat ", async () => {
    const p = createChatProvider(loadChatConfig());
    const r = await p.complete({ messages: [{ role: "user", content: "Reply with the word OK." }], maxTokens: 10, temperature: 0 });
    return `${p.id}  "${r.text.trim().slice(0, 40)}"  ${r.usage.inputTokens}+${r.usage.outputTokens} tokens`;
  }),
  await check("embed", async () => {
    const p = createEmbeddingProvider(loadEmbedConfig());
    const [v] = await p.embed(["a settings page with a danger zone"], "query");
    return `${p.id}  ${v.length} dims`;
  }),
];

  process.exit(results.every(Boolean) ? 0 : 1);
}

void main();
