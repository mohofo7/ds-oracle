"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Viewport = "mobile" | "tablet" | "desktop";
const WIDTHS: Record<Viewport, string> = { mobile: "375px", tablet: "768px", desktop: "100%" };

export type PreviewStatus =
  | { state: "idle" | "loading" | "rendered" }
  | { state: "error"; phase: "compile" | "runtime"; message: string };

/** Where the frame is served. Set NEXT_PUBLIC_PREVIEW_URL to host it on another domain. */
const FRAME_URL = process.env.NEXT_PUBLIC_PREVIEW_URL ?? "/preview/frame.html";

/**
 * Renders untrusted generated code in a sandboxed iframe (allow-scripts only, so an opaque origin with
 * no access to this page). Code goes in and results come back via postMessage; nothing in the frame
 * can crash the app.
 */
export function Preview({ code, onStatus }: { code: string | null; onStatus?: (s: PreviewStatus) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [dark, setDark] = useState(false);
  const [status, setStatus] = useState<PreviewStatus>({ state: "loading" });
  const renderId = useRef(0);
  const readyRef = useRef(false);

  const update = useCallback(
    (s: PreviewStatus) => {
      setStatus(s);
      onStatus?.(s);
    },
    [onStatus],
  );

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      // Only our frame; its origin is "null", so check the source window instead.
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== "object") return;
      const d = e.data as { type?: unknown; id?: unknown; phase?: unknown; message?: unknown };
      if (d.type === "ready") {
        if (readyRef.current) return;
        readyRef.current = true;
        setReady(true);
        update({ state: "idle" });
      } else if (d.id !== renderId.current) {
        return; // A stale result from an earlier render.
      } else if (d.type === "rendered") {
        update({ state: "rendered" });
      } else if (d.type === "error") {
        update({ state: "error", phase: d.phase === "compile" ? "compile" : "runtime", message: String(d.message ?? "Unknown error") });
      }
    }
    window.addEventListener("message", onMessage);
    // If the frame loaded before this listener existed, its "ready" was lost; ask again.
    frame.current?.contentWindow?.postMessage({ type: "hello" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [update]);

  useEffect(() => {
    if (!ready || code === null) return;
    renderId.current += 1;
    frame.current?.contentWindow?.postMessage({ type: "render", id: renderId.current, code }, "*");
  }, [ready, code, update]);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "theme", dark }, "*");
  }, [ready, dark]);

  const btn = (active: boolean) =>
    `rounded px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${active ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`;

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
          {status.state === "error" ? `${status.phase} error` : status.state}
        </span>
      </div>
      <div className="flex min-h-[480px] flex-1 justify-center overflow-auto rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
        <iframe
          ref={frame}
          title="Generated UI preview"
          src={FRAME_URL}
          sandbox="allow-scripts"
          onLoad={() => frame.current?.contentWindow?.postMessage({ type: "hello" }, "*")}
          className="h-full min-h-[480px] bg-white transition-[width]"
          style={{ width: WIDTHS[viewport] }}
        />
      </div>
      {status.state === "error" && (
        <div role="alert" className="max-h-48 overflow-auto rounded-md border border-red-300 bg-red-50 p-3 font-mono text-xs whitespace-pre-wrap text-red-900 dark:bg-red-950 dark:text-red-200">
          <strong className="font-sans">{status.phase === "compile" ? "Compile error" : "Runtime error"}:</strong> {status.message}
        </div>
      )}
    </section>
  );
}
