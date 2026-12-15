"use client";

import { useState } from "react";
import type { Plan } from "@/lib/generate/prompts";
import { Preview } from "./preview";

type Event =
  | { type: "plan"; plan: Plan; unknownCandidates: string[] }
  | { type: "context"; components: string[] }
  | { type: "code"; delta: string }
  | { type: "done"; code: string; usage: { inputTokens: number; outputTokens: number }; ms: { plan: number; generate: number } }
  | { type: "error"; message: string };

const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";

/** Minimal generate-and-preview UI. The full chat/code layout comes in Phase 5. */
export function Studio() {
  const [prompt, setPrompt] = useState("Settings page with a profile form and a danger zone");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [stream, setStream] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<string | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setPlan(null);
    setStream("");
    setError(null);
    setStats(null);
    try {
      const res = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
      if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) handle(JSON.parse(line) as Event);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function handle(ev: Event) {
    if (ev.type === "plan") setPlan(ev.plan);
    else if (ev.type === "code") setStream((s) => s + ev.delta);
    else if (ev.type === "done") {
      setCode(ev.code);
      setStats(`${ev.usage.inputTokens} in / ${ev.usage.outputTokens} out tokens · plan ${(ev.ms.plan / 1000).toFixed(1)} s · code ${(ev.ms.generate / 1000).toFixed(1)} s`);
    } else if (ev.type === "error") setError(ev.message);
  }

  return (
    <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(320px,2fr)_3fr]">
      <div className="flex min-h-0 flex-col gap-3">
        <form onSubmit={run} className="flex flex-col gap-2">
          <label htmlFor="prompt" className="text-sm font-medium">
            Describe the UI
          </label>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            className={`rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700 ${focusRing}`}
          />
          <button type="submit" disabled={busy || prompt.trim().length < 3} className={`self-start rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 ${focusRing}`}>
            {busy ? "Generating…" : "Generate"}
          </button>
        </form>
        {error && (
          <p role="alert" className="rounded-md border border-red-300 p-2 text-sm text-red-800 dark:text-red-300">
            {error}
          </p>
        )}
        {plan && (
          <section aria-label="Plan" className="text-sm">
            <h2 className="font-medium">Plan</h2>
            <p className="text-zinc-600 dark:text-zinc-400">{plan.summary}</p>
            <ul className="mt-1 list-disc pl-5">
              {plan.parts.map((p) => (
                <li key={p.name}>
                  <span className="font-medium">{p.name}</span>: {p.components.join(", ") || "no catalog match"} <span className="text-zinc-500">({p.reason})</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {stream && (
          <section aria-label="Code" className="flex min-h-0 flex-1 flex-col">
            <h2 className="text-sm font-medium">Code {stats && <span className="font-normal text-zinc-500">· {stats}</span>}</h2>
            <pre tabIndex={0} className={`mt-1 min-h-0 flex-1 overflow-auto rounded-md bg-zinc-100 p-2 text-xs dark:bg-zinc-900 ${focusRing}`}>
              <code>{code ?? stream}</code>
            </pre>
          </section>
        )}
      </div>
      <Preview code={code} />
    </div>
  );
}
