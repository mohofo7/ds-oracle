"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { analyze, type Analysis } from "@/lib/client/analysis";
import type { Plan } from "@/lib/generate/prompts";
import { LIBRARIES, LIBRARY_IDS, type LibraryId } from "@/lib/libraries";
import { formatProblems, renderProblems, repairFeedback, type Problem } from "@/lib/validate/problems";
import { Preview, type PreviewHandle, type Selection } from "./preview";

type Event =
  | { type: "plan"; plan: Plan; unknownCandidates: string[] }
  | { type: "context"; components: string[] }
  | { type: "code"; delta: string }
  | { type: "done"; code: string; usage: { inputTokens: number; outputTokens: number } }
  | { type: "error"; message: string };

interface Turn {
  role: "user" | "assistant";
  text: string;
  /** Problems found per attempt (assistant turns): [2, 0] means one repair fixed two problems. */
  attempts?: number[];
}
interface Version {
  id: number;
  label: string;
  code: string;
}

/** Repair rounds after the first draft, as in the generation eval. */
const MAX_RETRIES = 3;
const EDIT_DEBOUNCE_MS = 600;

const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";
const button = `rounded-md border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800 ${focusRing}`;
const primary = `rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 ${focusRing}`;

/** Stream one /api/generate call; returns the plan (first turn only) and the final code. */
async function callGenerate(body: object, accessCode: string, onDelta: (text: string) => void) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (accessCode) headers["x-access-code"] = accessCode;
  const res = await fetch("/api/generate", { method: "POST", headers, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let text = "";
  let plan: Plan | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const ev = JSON.parse(line) as Event;
      if (ev.type === "plan") plan = ev.plan;
      else if (ev.type === "code") onDelta((text += ev.delta));
      else if (ev.type === "error") throw new Error(ev.message);
      else if (ev.type === "done") return { plan, code: ev.code };
    }
  }
  throw new Error("The stream ended before the code was done.");
}

const mention = (s: Selection) => `@${s.name}:${s.line}`;

/** Follow-up instruction, scoped to the elements mentioned from the preview when there are any. */
function followUp(instruction: string, sels: Selection[]): string {
  if (!sels.length) return instruction;
  const list = sels.map((s) => `- ${mention(s)}: the <${s.name}> element that starts at line ${s.line}${s.text ? ` ("${s.text.slice(0, 80)}")` : ""}`);
  return `Change only these elements and their children:\n${list.join("\n")}\nInstruction (it may refer to them by their @mention): ${instruction}\nLeave the rest of the file as it is.`;
}

/** Chat on the left, editable code in the middle, sandboxed preview on the right. */
export function Studio() {
  const preview = useRef<PreviewHandle>(null);
  const [providers, setProviders] = useState<string[]>([]);
  const [access, setAccess] = useState<"open" | "code" | "off">("open");
  // Kept for this tab only, so a reload doesn't ask again; never stored beyond the session.
  const [accessCode, setAccessCode] = useState("");
  const [provider, setProvider] = useState("");
  const [library, setLibrary] = useState<LibraryId>("shadcn");
  const [input, setInput] = useState("Settings page with a profile form and a danger zone");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [request, setRequest] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [code, setCode] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [used, setUsed] = useState<Analysis["used"]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [mentions, setMentions] = useState<Selection[]>([]);
  const [copied, setCopied] = useState(false);
  const editTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const checkId = useRef(0);

  useEffect(() => {
    void fetch("/api/providers")
      .then((r) => r.json() as Promise<{ providers?: string[]; access?: "open" | "code" | "off" }>)
      .then((d) => {
        setProviders(d.providers ?? []);
        setAccess(d.access ?? "open");
        setAccessCode(sessionStorage.getItem("dso-access-code") ?? "");
      })
      .catch(() => setProviders([]));
  }, []);

  /** Typecheck + lint in the worker, then render the annotated copy. Null when a newer check replaced this one. */
  async function check(c: string): Promise<Problem[] | null> {
    const id = ++checkId.current;
    let a: Analysis;
    try {
      a = await analyze(c, library);
    } catch {
      a = { problems: [], used: [], annotated: c }; // No type bundle (preview:build not run): render only.
    }
    const r = await preview.current!.render(a.annotated);
    if (r.phase === "superseded" || id !== checkId.current) return null;
    const all = [...a.problems, ...renderProblems(r)];
    setUsed(a.used);
    setProblems(all);
    return all;
  }

  function saveVersion(c: string, label: string) {
    setVersions((v) => [...v, { id: v.length + 1, label, code: c }]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const instruction = input.trim();
    if (instruction.length < 3 || busy) return;
    const first = !plan;
    const scoped = first ? instruction : followUp(instruction, mentions);
    setTurns((t) => [...t, { role: "user", text: mentions.length && !first ? `${instruction} (on ${mentions.map(mention).join(", ")})` : instruction }]);
    setInput("");
    setError(null);
    setMentions([]);
    setSelecting(false);
    try {
      let p = plan;
      let req = request;
      let c: string;
      setBusy(first ? "Planning and writing…" : "Applying the change…");
      if (first) {
        const r = await callGenerate({ prompt: instruction, provider: provider || undefined, library }, accessCode, setCode);
        p = r.plan ?? null;
        req = instruction;
        c = r.code;
        setPlan(p);
        setRequest(req);
      } else {
        c = (await callGenerate({ prompt: req, provider: provider || undefined, library, revise: { plan: p, code, feedback: scoped } }, accessCode, setCode)).code;
      }
      setCode(c);
      // Validate, and feed problems back to the model until clean or out of retries.
      const attempts: number[] = [];
      for (let i = 0; ; i++) {
        setBusy(i === 0 ? "Checking…" : `Checking repair ${i}…`);
        const found = (await check(c)) ?? [];
        attempts.push(found.length);
        if (!found.length || i >= MAX_RETRIES) break;
        setBusy(`Fixing ${found.length} problem${found.length > 1 ? "s" : ""} (repair ${i + 1} of ${MAX_RETRIES})…`);
        c = (await callGenerate({ prompt: req, provider: provider || undefined, library, revise: { plan: p, code: c, feedback: repairFeedback(formatProblems(found)) } }, accessCode, setCode)).code;
        setCode(c);
      }
      const left = attempts.at(-1)!;
      const summary = first && p ? `${p.summary.replace(/[^.!?]$/, "$&.")} ` : "";
      setTurns((t) => [
        ...t,
        { role: "assistant", text: `${summary}${left ? `${left} problem${left > 1 ? "s" : ""} left after ${MAX_RETRIES} repairs.` : "No problems found."}`, attempts },
      ]);
      saveVersion(c, instruction.slice(0, 60));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function edit(next: string) {
    setCode(next);
    clearTimeout(editTimer.current);
    editTimer.current = setTimeout(() => void check(next), EDIT_DEBOUNCE_MS);
  }

  function restore(v: Version) {
    setCode(v.code);
    void check(v.code);
  }

  function reset() {
    setTurns([]);
    setPlan(null);
    setRequest("");
    setCode("");
    setProblems([]);
    setUsed([]);
    setVersions([]);
    setMentions([]);
    setSelecting(false);
    setError(null);
  }

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function download() {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "Generated.tsx" });
    a.click();
    URL.revokeObjectURL(url);
  }

  const reasonFor = (name: string) => plan?.parts.filter((p) => p.components.includes(name)).map((p) => `${p.name}: ${p.reason}`) ?? [];
  const unsaved = code && code !== versions.at(-1)?.code;

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-auto p-4 xl:grid-cols-[minmax(280px,1fr)_minmax(320px,1.3fr)_minmax(360px,1.7fr)]">
      <section aria-label="Chat" className="flex min-h-0 flex-col gap-3">
        <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto text-sm" aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className={t.role === "user" ? "self-end rounded-md bg-zinc-100 px-3 py-2 dark:bg-zinc-800" : "px-1"}>
              {t.text}
              {t.attempts && t.attempts.length > 1 && <span className="block text-xs text-zinc-500">Problems per attempt: {t.attempts.join(" → ")}</span>}
            </li>
          ))}
          {busy && <li className="px-1 text-zinc-500">{busy}</li>}
        </ol>
        {error && (
          <p role="alert" className="rounded-md border border-red-300 p-2 text-sm text-red-800 dark:text-red-300">
            {error}
          </p>
        )}
        {access === "off" && (
          <p className="rounded-md border border-zinc-300 p-3 text-sm dark:border-zinc-700">
            Live generation is off on this site, so it makes no model calls.{" "}
            <Link href="/gallery" className="underline underline-offset-4">
              Browse saved generations
            </Link>{" "}
            to see the prompt, plan, repairs and live preview of real runs.
          </p>
        )}
        {access === "code" && (
          <p className="flex flex-col gap-1 text-sm">
            <label htmlFor="access-code" className="font-medium">
              Access code
            </label>
            <input
              id="access-code"
              type="password"
              autoComplete="off"
              value={accessCode}
              onChange={(e) => {
                setAccessCode(e.target.value);
                sessionStorage.setItem("dso-access-code", e.target.value);
              }}
              aria-describedby="access-code-help"
              className={`rounded-md border border-zinc-300 bg-transparent p-2 dark:border-zinc-700 ${focusRing}`}
            />
            <span id="access-code-help" className="text-xs text-zinc-600 dark:text-zinc-400">
              Live generation needs a code from the owner. Without one, see the <Link href="/gallery" className="underline underline-offset-4">gallery</Link>.
            </span>
          </p>
        )}
        <form onSubmit={send} className="flex flex-col gap-2">
          <label htmlFor="prompt" className="text-sm font-medium">
            {plan ? "Ask for a change" : "Describe the UI"}
          </label>
          {mentions.length > 0 && (
            <ul aria-label="Mentioned components" className="flex flex-wrap gap-1 text-xs">
              {mentions.map((m) => (
                <li key={m.line + m.name} className="flex items-center gap-1 rounded bg-blue-100 py-0.5 pl-2 pr-0.5 text-blue-900 dark:bg-blue-950 dark:text-blue-200" title={[m.props, m.text && `"${m.text}"`].filter(Boolean).join(" · ")}>
                  {mention(m)}
                  {m.text && <span className="max-w-32 truncate opacity-75">&quot;{m.text}&quot;</span>}
                  <button type="button" aria-label={`Remove ${mention(m)}`} onClick={() => setMentions((all) => all.filter((x) => x !== m))} className={`rounded px-1 hover:bg-blue-200 dark:hover:bg-blue-900 ${focusRing}`}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <textarea
            id="prompt"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.currentTarget.form?.requestSubmit()}
            rows={3}
            className={`rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700 ${focusRing}`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={!!busy || access === "off" || input.trim().length < 3} className={primary}>
              {plan ? "Send" : "Generate"}
            </button>
            {plan && (
              <button type="button" aria-pressed={selecting} disabled={!!busy} onClick={() => setSelecting(!selecting)} className={button}>
                {selecting ? "Done picking" : "Pick elements"}
              </button>
            )}
            {plan && (
              <button type="button" disabled={!!busy} onClick={reset} className={button}>
                New
              </button>
            )}
            <label className="ml-auto flex items-center gap-1 text-xs" title={plan ? "Start a new UI (New) to switch library" : undefined}>
              Library
              <select value={library} onChange={(e) => setLibrary(e.target.value as LibraryId)} disabled={!!busy || !!plan} className={`rounded border border-zinc-300 bg-transparent p-1 dark:border-zinc-700 ${focusRing}`}>
                {LIBRARY_IDS.map((id) => (
                  <option key={id} value={id}>
                    {LIBRARIES[id].title}
                  </option>
                ))}
              </select>
            </label>
            {providers.length > 1 && (
              <label className="flex items-center gap-1 text-xs">
                Model
                <select value={provider} onChange={(e) => setProvider(e.target.value)} disabled={!!busy} className={`rounded border border-zinc-300 bg-transparent p-1 dark:border-zinc-700 ${focusRing}`}>
                  {providers.map((id, i) => (
                    <option key={id} value={i === 0 ? "" : id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </form>
        {used.length > 0 && (
          <section aria-label="Components used" className="text-sm">
            <h2 className="font-medium">Components used</h2>
            <ul className="mt-1 flex flex-col gap-1">
              {used.map((u) => (
                <li key={u.name}>
                  <a href={u.docsUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                    {u.title}
                  </a>
                  {reasonFor(u.name).map((r) => (
                    <span key={r} className="block text-xs text-zinc-500">
                      {r}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        )}
        {versions.length > 0 && (
          <section aria-label="History" className="text-sm">
            <h2 className="font-medium">History</h2>
            <ol className="mt-1 flex flex-col gap-1">
              {versions.map((v) => (
                <li key={v.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    v{v.id} · {v.label}
                  </span>
                  <button type="button" disabled={!!busy || v.code === code} onClick={() => restore(v)} className={button} aria-label={`Restore version ${v.id}`}>
                    {v.code === code ? "Current" : "Restore"}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}
      </section>

      <section aria-label="Code" className="flex min-h-[320px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-medium">Code</h2>
          <button type="button" disabled={!code || !!busy || !unsaved} onClick={() => saveVersion(code, "Manual edit")} className={button}>
            Save version
          </button>
          <button type="button" disabled={!code} onClick={() => void copy()} className={button}>
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" disabled={!code} onClick={download} className={button}>
            Download .tsx
          </button>
        </div>
        <textarea
          aria-label="Generated code"
          value={code}
          onChange={(e) => edit(e.target.value)}
          readOnly={!!busy}
          spellCheck={false}
          placeholder="Generated code appears here. Edit it to update the preview."
          className={`min-h-[320px] flex-1 resize-none rounded-md bg-zinc-100 p-2 font-mono text-xs dark:bg-zinc-900 ${focusRing}`}
        />
        {problems.length > 0 && (
          <section aria-label="Problems" className="max-h-40 overflow-auto rounded-md border border-amber-300 p-2 text-xs">
            <h3 className="font-medium">
              {problems.length} problem{problems.length > 1 ? "s" : ""}
            </h3>
            <pre className="whitespace-pre-wrap">{formatProblems(problems)}</pre>
          </section>
        )}
      </section>

      <Preview
        key={library}
        ref={preview}
        library={library}
        selecting={selecting}
        onSelect={(s) => setMentions((all) => (all.some((x) => x.line === s.line && x.name === s.name) ? all : [...all, s]))}
      />
    </div>
  );
}
