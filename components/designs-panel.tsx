import { useRef } from "react";
import type { DesignSummary } from "@/lib/client/designs";
import { LIBRARIES } from "@/lib/libraries";
import { button } from "./studio-ui";

/** The designs saved in this browser, newest first. */
export function DesignsPanel({ designs, currentId, disabled, onOpen, onDelete, onExport, onImport }: {
  designs: DesignSummary[];
  currentId: string | null;
  disabled: boolean;
  onOpen: (id: string) => void;
  onDelete: (d: DesignSummary) => void;
  /** Absent when there is nothing to export. */
  onExport?: () => void;
  onImport: (file: File) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <section id="designs-panel" aria-label="My designs" className="border-b-2 border-ink bg-white p-4 text-[0.875rem]">
      <p className="m-0 text-[0.8125rem] text-ink/70">Saved automatically, in this browser only. To continue elsewhere, export the design and import the file there.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={disabled || !onExport} onClick={onExport} className={button}>
          Export design
        </button>
        <input ref={file} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-label="Design file" onChange={(e) => { if (e.target.files?.[0]) onImport(e.target.files[0]); e.target.value = ""; }} />
        <button type="button" disabled={disabled} onClick={() => file.current?.click()} className={button}>
          Import design
        </button>
      </div>
      {designs.length > 0 && (
        <ul className="m-0 mt-2 flex max-h-72 list-none flex-col overflow-auto p-0">
          {designs.map((d) => (
            <li key={d.id} className="flex items-center gap-2 border-b border-ink/15 py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{d.title}</span>
                <span className="block text-[0.75rem] text-ink/70">
                  {LIBRARIES[d.library].title} · {new Date(d.updated).toLocaleString()}
                </span>
              </span>
              {d.id === currentId ? (
                <span className="tag">Current</span>
              ) : (
                <button type="button" disabled={disabled} onClick={() => onOpen(d.id)} aria-label={`Open ${d.title}`} className={button}>
                  Open
                </button>
              )}
              <button type="button" disabled={disabled} onClick={() => onDelete(d)} aria-label={`Delete ${d.title}`} className={button}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
