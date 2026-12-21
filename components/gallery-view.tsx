"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toFrameBrand } from "@/lib/brand/frame";
import type { GalleryEntry } from "@/lib/gallery";
import { groupBySource, SOURCE_LABELS } from "@/lib/guidelines/types";
import { LIBRARIES } from "@/lib/libraries";
import { formatProblems } from "@/lib/validate/problems";
import { Preview, type PreviewHandle } from "./preview";
import { button } from "./studio-ui";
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
    <div className="grid min-h-0 flex-1 overflow-auto xl:grid-cols-[minmax(260px,1fr)_minmax(320px,1.4fr)_minmax(360px,1.8fr)] xl:overflow-hidden">
      <nav aria-label="Saved generations" className="border-b-2 border-ink p-4 xl:min-h-0 xl:overflow-auto xl:border-r-2 xl:border-b-0">
        <h2 className="label m-0 mb-3">Saved generations · {entries.length}</h2>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                aria-pressed={e.id === entry.id}
                onClick={() => {
                  setSelected(e.id);
                  setAttempt(e.attempts.length - 1);
                }}
                className={`w-full cursor-pointer border-2 border-ink p-3 text-left transition-colors duration-200 ${e.id === entry.id ? "bg-ink text-paper" : "bg-white text-ink hover:bg-paper"}`}
              >
                {e.brand && <span className={`tag mb-1.5 ${e.id === entry.id ? "bg-paper text-ink" : ""}`}>{e.brand.name} brand</span>}
                <span className="block font-bold">{e.prompt}</span>
                <span className="mt-1 block text-[0.8125rem] opacity-75">
                  {LIBRARIES[e.library].title} · {e.provider} · problems {e.attempts.map((a) => a.problems.length).join(" → ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Run" className="flex flex-col gap-4 border-b-2 border-ink p-4 xl:min-h-0 xl:overflow-auto xl:border-r-2 xl:border-b-0">
        <h2 className="m-0 text-title text-ink">{entry.prompt}</h2>
        <p className="m-0 text-[0.8125rem] text-ink/70">
          {LIBRARIES[entry.library].title} · {entry.provider} · {(entry.ms / 1000).toFixed(1)} s · {entry.tokens.input + entry.tokens.output} tokens ·{" "}
          {new Date(entry.date).toLocaleDateString("en", { dateStyle: "medium" })}
        </p>
        <section aria-label="Plan">
          <h3 className="label m-0 mb-2">Plan</h3>
          <p className="m-0">{entry.plan.summary}</p>
          <ul className="mt-2 mb-0 flex list-none flex-col gap-1.5 p-0 text-[0.875rem]">
            {entry.plan.parts.map((p) => (
              <li key={p.name}>
                <span className="font-bold">{p.name}</span>: <span className="font-mono text-[0.8125rem]">{p.components.join(", ") || "no catalog match"}</span>{" "}
                <span className="text-ink/70">{p.reason}</span>
              </li>
            ))}
          </ul>
        </section>
        {entry.guidelines && (
          <section aria-label="Guidelines used">
            <h3 className="label m-0 mb-2">Guidelines · {entry.guidelines.label}</h3>
            {groupBySource(entry.guidelines.used).map(([source, items]) => (
              <div key={source} className="mt-1">
                <h4 className="m-0 mb-1 text-[0.8125rem] font-bold">{SOURCE_LABELS[source]}</h4>
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[0.8125rem]">
                  {items.map((g) => (
                    <li key={g.id}>
                      {g.url ? (
                        <a href={g.url} target="_blank" rel="noreferrer">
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
        <div role="group" aria-label="Attempts" className="flex flex-wrap gap-1.5">
          {entry.attempts.map((a, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={a === shown}
              onClick={() => setAttempt(i)}
              className={button}
            >
              {attemptLabel(i)} · {a.problems.length} problem{a.problems.length === 1 ? "" : "s"}
            </button>
          ))}
        </div>
        {shown.problems.length > 0 && (
          <section aria-label="Problems" className="max-h-40 shrink-0 overflow-auto border-2 border-danger bg-white p-3 text-danger">
            <pre className="m-0 font-mono text-[0.75rem] leading-relaxed whitespace-pre-wrap">{formatProblems(shown.problems)}</pre>
          </section>
        )}
        <pre tabIndex={0} aria-label="Code" className="m-0 min-h-[240px] flex-1 shrink-0 overflow-auto bg-well p-4 font-mono text-[0.8125rem] leading-relaxed text-paper [font-variant-ligatures:none] focus-visible:outline-offset-[-3px]">
          <code>{shown.code}</code>
        </pre>
      </section>

      <div className="flex min-h-[640px] flex-col xl:min-h-0">
        <Preview key={entry.library} ref={preview} library={entry.library} brand={frameBrand} />
      </div>
    </div>
  );
}
