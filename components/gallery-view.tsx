"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toFrameBrand } from "@/lib/brand/frame";
import type { GalleryEntry } from "@/lib/gallery";
import { groupBySource, SOURCE_LABELS } from "@/lib/guidelines/types";
import { LIBRARIES } from "@/lib/libraries";
import { formatProblems } from "@/lib/validate/problems";
import { Preview, type PreviewHandle } from "./preview";

const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";
const attemptLabel = (i: number) => (i === 0 ? "Draft" : `Repair ${i}`);

/** Pick a saved run; step through its draft and repairs; the preview renders the chosen attempt live. */
export function GalleryView({ entries }: { entries: GalleryEntry[] }) {
  const [selected, setSelected] = useState(entries[0].id);
  const entry = entries.find((e) => e.id === selected) ?? entries[0];
  const [attempt, setAttempt] = useState(entry.attempts.length - 1);
  const preview = useRef<PreviewHandle>(null);
  const shown = entry.attempts[Math.min(attempt, entry.attempts.length - 1)];
  const frameBrand = useMemo(() => (entry.brand ? toFrameBrand(entry.brand) : null), [entry.brand]);

  useEffect(() => {
    void preview.current?.render(shown.code);
  }, [shown]);

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-auto p-4 xl:grid-cols-[minmax(260px,1fr)_minmax(320px,1.4fr)_minmax(360px,1.8fr)]">
      <nav aria-label="Saved generations" className="min-h-0 overflow-auto">
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                aria-pressed={e.id === entry.id}
                onClick={() => {
                  setSelected(e.id);
                  setAttempt(e.attempts.length - 1);
                }}
                className={`w-full rounded-md border p-2 text-left text-sm ${e.id === entry.id ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"} ${focusRing}`}
              >
                {e.prompt}
                {e.brand && <span className="ml-1 font-bold">· {e.brand.name} brand</span>}
                <span className="mt-1 block text-xs text-zinc-600 dark:text-zinc-400">
                  {LIBRARIES[e.library].title} · {e.provider} · problems {e.attempts.map((a) => a.problems.length).join(" → ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Run" className="flex min-h-0 flex-col gap-3 text-sm">
        <h2 className="font-medium">{entry.prompt}</h2>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          {LIBRARIES[entry.library].title} · {entry.provider} · {(entry.ms / 1000).toFixed(1)} s · {entry.tokens.input + entry.tokens.output} tokens ·{" "}
          {new Date(entry.date).toLocaleDateString("en", { dateStyle: "medium" })}
        </p>
        <section aria-label="Plan">
          <h3 className="font-medium">Plan</h3>
          <p className="text-zinc-700 dark:text-zinc-300">{entry.plan.summary}</p>
          <ul className="mt-1 list-disc pl-5">
            {entry.plan.parts.map((p) => (
              <li key={p.name}>
                <span className="font-medium">{p.name}</span>: {p.components.join(", ") || "no catalog match"}{" "}
                <span className="text-zinc-600 dark:text-zinc-400">({p.reason})</span>
              </li>
            ))}
          </ul>
        </section>
        {entry.guidelines && (
          <section aria-label="Guidelines used">
            <h3 className="font-medium">Guidelines: {entry.guidelines.label}</h3>
            {groupBySource(entry.guidelines.used).map(([source, items]) => (
              <div key={source} className="mt-1">
                <h4 className="text-xs font-medium">{SOURCE_LABELS[source]}</h4>
                <ul className="flex flex-col gap-1">
                  {items.map((g) => (
                    <li key={g.id} className="text-xs">
                      {g.url ? (
                        <a href={g.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                          {g.page} — {g.heading}
                        </a>
                      ) : (
                        `${g.page} — ${g.heading}`
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
        <div role="group" aria-label="Attempts" className="flex flex-wrap gap-1">
          {entry.attempts.map((a, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={a === shown}
              onClick={() => setAttempt(i)}
              className={`rounded px-2 py-1 text-xs ${a === shown ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "border border-zinc-300 dark:border-zinc-700"} ${focusRing}`}
            >
              {attemptLabel(i)} · {a.problems.length} problem{a.problems.length === 1 ? "" : "s"}
            </button>
          ))}
        </div>
        {shown.problems.length > 0 && (
          <section aria-label="Problems" className="max-h-40 overflow-auto rounded-md border border-amber-300 p-2 text-xs">
            <pre className="whitespace-pre-wrap">{formatProblems(shown.problems)}</pre>
          </section>
        )}
        <pre tabIndex={0} aria-label="Code" className={`min-h-[240px] flex-1 overflow-auto rounded-md bg-zinc-100 p-2 text-xs dark:bg-zinc-900 ${focusRing}`}>
          <code>{shown.code}</code>
        </pre>
      </section>

      <Preview key={entry.library} ref={preview} library={entry.library} brand={frameBrand} />
    </div>
  );
}
