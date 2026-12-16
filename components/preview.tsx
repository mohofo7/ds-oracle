"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { LIBRARIES, type LibraryId } from "@/lib/libraries";
import type { RenderOutcome } from "@/lib/validate/problems";

export type Viewport = "mobile" | "tablet" | "desktop";
const WIDTHS: Record<Viewport, string> = { mobile: "375px", tablet: "768px", desktop: "100%" };

/** An element picked in the preview: its source line, component name, literal props and visible text. */
export interface Selection {
  line: number;
  name: string;
  props: string;
  text: string;
}

export interface PreviewHandle {
  /** Render code in the frame; resolves with the result (and axe violations) or the error. */
  render(code: string): Promise<RenderOutcome>;
}

/** Where the frame pages are served. Set NEXT_PUBLIC_PREVIEW_URL (ending in /) to host them on another domain. */
const FRAME_BASE = process.env.NEXT_PUBLIC_PREVIEW_URL ?? "/preview/";
const RENDER_TIMEOUT_MS = 20_000;

/**
 * Renders untrusted generated code in a sandboxed iframe (allow-scripts only, so an opaque origin with
 * no access to this page; its CSP blocks network access). Code goes in and results come back via
 * postMessage; nothing in the frame can crash the app.
 */
export function Preview({
  ref,
  library = "shadcn",
  selecting = false,
  onSelect,
}: {
  ref?: Ref<PreviewHandle>;
  /** Which library's frame to load. Changing it needs a remount (give Preview a key), since the frame reloads. */
  library?: LibraryId;
  selecting?: boolean;
  onSelect?: (s: Selection) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [dark, setDark] = useState(false);
  const [last, setLast] = useState<RenderOutcome | null>(null);
  const [ready] = useState(() => {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  });
  const waiting = useRef(new Map<number, (r: RenderOutcome) => void>());
  const renderId = useRef(0);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const post = (msg: unknown) => frame.current?.contentWindow?.postMessage(msg, "*");

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      // Only our frame; its origin is "null", so check the source window instead.
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== "object") return;
      const d = e.data as Record<string, unknown>;
      if (d.type === "ready") return ready.resolve();
      if (d.type === "select" && typeof d.line === "number") {
        return onSelectRef.current?.({ line: d.line, name: String(d.name ?? ""), props: String(d.props ?? ""), text: String(d.text ?? "") });
      }
      const done = typeof d.id === "number" ? waiting.current.get(d.id) : undefined;
      if (!done) return; // Not ours, or a stale result.
      waiting.current.delete(d.id as number);
      if (d.type === "rendered") done({ ok: true, violations: Array.isArray(d.violations) ? (d.violations as RenderOutcome["violations"]) : [] });
      else if (d.type === "error") done({ ok: false, phase: d.phase === "compile" ? "compile" : "runtime", message: String(d.message ?? "Unknown error") });
    }
    window.addEventListener("message", onMessage);
    // If the frame loaded before this listener existed, its "ready" was lost; ask again.
    post({ type: "hello" });
    return () => window.removeEventListener("message", onMessage);
  }, [ready]);

  useImperativeHandle(ref, () => ({
    async render(code) {
      await ready.promise;
      const id = ++renderId.current;
      // Only the latest render matters; resolve older waiters as superseded.
      for (const [old, resolve] of waiting.current) {
        waiting.current.delete(old);
        resolve({ ok: false, phase: "superseded", message: "A newer render replaced this one." });
      }
      const result = await new Promise<RenderOutcome>((resolve) => {
        waiting.current.set(id, resolve);
        setTimeout(() => {
          if (waiting.current.delete(id)) resolve({ ok: false, phase: "timeout", message: `No result in ${RENDER_TIMEOUT_MS / 1000} s.` });
        }, RENDER_TIMEOUT_MS);
        post({ type: "render", id, code });
      });
      if (result.phase !== "superseded") setLast(result);
      return result;
    },
  }));

  useEffect(() => {
    void ready.promise.then(() => post({ type: "theme", dark }));
  }, [dark, ready]);
  useEffect(() => {
    void ready.promise.then(() => post({ type: "select-mode", on: selecting }));
  }, [selecting, ready]);

  const btn = (active: boolean) =>
    `rounded px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`;
  const serious = last?.violations?.filter((v) => v.impact === "serious" || v.impact === "critical").length ?? 0;

  return (
    <section aria-label="Preview" className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Viewport" className="flex gap-1">
          {(Object.keys(WIDTHS) as Viewport[]).map((v) => (
            <button key={v} type="button" aria-pressed={viewport === v} onClick={() => setViewport(v)} className={btn(viewport === v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)} className={btn(dark)}>
          {dark ? "Dark" : "Light"}
        </button>
        <span role="status" className="ml-auto text-xs text-zinc-500">
          {!last ? "" : last.ok ? `rendered${last.violations?.length ? ` · ${last.violations.length} a11y issue${last.violations.length > 1 ? "s" : ""}${serious ? ` (${serious} serious)` : ""}` : ""}` : `${last.phase} error`}
        </span>
      </div>
      <div className="flex min-h-[480px] flex-1 justify-center overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
        <iframe
          ref={frame}
          title="Generated UI preview"
          src={FRAME_BASE + LIBRARIES[library].frame}
          sandbox="allow-scripts"
          onLoad={() => post({ type: "hello" })}
          className={`h-full min-h-[480px] bg-white transition-[width] ${selecting ? "ring-2 ring-blue-600" : ""}`}
          style={{ width: WIDTHS[viewport] }}
        />
      </div>
      {last && !last.ok && (
        <div role="alert" className="max-h-48 overflow-auto rounded-md border border-red-300 bg-red-50 p-3 font-mono text-xs whitespace-pre-wrap text-red-900 dark:bg-red-950 dark:text-red-200">
          <strong className="font-sans">{last.phase === "compile" ? "Compile error" : "Runtime error"}:</strong> {last.message}
        </div>
      )}
    </section>
  );
}
