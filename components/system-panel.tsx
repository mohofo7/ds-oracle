"use client";

import { useRef, useState } from "react";
import { systemFromFiles } from "@/lib/client/system-files";
import type { System, SystemInfo } from "@/lib/system/system";
import { button, field } from "./studio-ui";

const label = "flex flex-col gap-1 font-bold";
const input = `${field} p-1.5 font-normal`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Uploads, shows and removes the user's own components. `onChange` reads them and rejects when that fails. */
export function SystemPanel({ system, info, disabled, onChange }: {
  system: System | null;
  info: SystemInfo | null;
  disabled: boolean;
  onChange(next: System | null): Promise<void>;
}) {
  const folder = useRef<HTMLInputElement>(null);
  const extra = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: () => Promise<System | null> | System | null) {
    setReading(true);
    setError(null);
    try {
      await onChange(await next());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  }
  const onFiles = (add?: System) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length) void change(() => systemFromFiles(files, add));
  };

  return (
    <div id="system-menu" className="border-2 border-ink bg-white p-3 text-[0.875rem]">
      <fieldset disabled={disabled || reading} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="sr-only">Your components</legend>
        <p className="m-0 text-[0.8125rem] text-ink/70">
          Pick the folder with your React, TypeScript and Tailwind components. The code stays in this browser: the model only gets names, props, descriptions and
          color names.
        </p>
        {/* webkitdirectory isn't in React's types */}
        <input ref={folder} type="file" multiple {...{ webkitdirectory: "" }} className="sr-only" tabIndex={-1} aria-label="Components folder" onChange={onFiles()} />
        <input ref={extra} type="file" multiple accept=".css,.ts,.tsx" className="sr-only" tabIndex={-1} aria-label="More component files" onChange={onFiles(system ?? undefined)} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => folder.current?.click()} className={button}>
            {system ? "Replace folder" : "Choose folder"}
          </button>
          {system && (
            <>
              <button type="button" onClick={() => extra.current?.click()} title="For example the global stylesheet with your colors, when it is in another folder" className={button}>
                Add stylesheet
              </button>
              <button type="button" onClick={() => void change(() => null)} className={button}>
                Remove
              </button>
            </>
          )}
        </div>
        {system && (
          <div key={system.id} className="flex flex-wrap gap-3">
            <label className={label}>
              Name
              <input
                defaultValue={system.name}
                maxLength={60}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== system.name) void change(() => ({ ...system, id: crypto.randomUUID(), name }));
                }}
                className={input}
              />
            </label>
            <label className={label}>
              Import path
              <input
                defaultValue={system.base}
                maxLength={200}
                spellCheck={false}
                onBlur={(e) => {
                  const base = e.target.value.trim().replace(/\/+$/, "");
                  if (base && base !== system.base) void change(() => ({ ...system, id: crypto.randomUUID(), base }));
                }}
                className={`${input} font-mono`}
              />
            </label>
          </div>
        )}
        <p role="status" className="m-0 empty:hidden">
          {reading
            ? "Reading your components…"
            : info && `${plural(info.summary.components.length, "component")} ready, ${info.summary.colors.length ? plural(info.summary.colors.length, "color") : "no colors of your own (shadcn/ui's defaults are used)"}.`}
        </p>
        {info && !reading && info.skipped.length > 0 && (
          <details>
            <summary className="cursor-pointer font-bold">{plural(info.skipped.length, "component")} left out</summary>
            <ul className="m-0 mt-1 max-h-40 overflow-auto pl-5 text-[0.8125rem]">
              {info.skipped.map((s) => (
                <li key={s.file}>
                  <span className="font-mono">{s.file}</span>: {s.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        {error && (
          <p role="alert" className="m-0 border-2 border-danger p-2 text-danger">
            {error}
          </p>
        )}
      </fieldset>
    </div>
  );
}
