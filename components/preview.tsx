"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { FrameBrand } from "@/lib/brand/frame";
import { LIBRARIES, type LibraryId } from "@/lib/libraries";
import type { FrameSystem } from "@/lib/system/system";
import type { UiState } from "@/lib/ui-states";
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
  /** Render code in the frame, in one of its extra states if given; resolves with the result (and axe violations) or the error. */
  render(code: string, state?: UiState | null): Promise<RenderOutcome>;
}

/** Where the frame pages are served. Set NEXT_PUBLIC_PREVIEW_URL (ending in /) to host them on another domain. */
const FRAME_BASE = process.env.NEXT_PUBLIC_PREVIEW_URL ?? "/preview/";
/** Size of the page inside a thumbnail: wide enough for desktop layouts. */
const THUMB = { width: 1024, height: 1280 };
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
  brand = null,
  system = null,
  states = [],
  state = null,
  onState,
  className = "",
  thumbnail,
}: {
  ref?: Ref<PreviewHandle>;
  /** Which library's frame to load. Changing it needs a remount (give Preview a key), since the frame reloads. */
  library?: LibraryId;
  selecting?: boolean;
  onSelect?: (s: Selection) => void;
  /** The brand kit to apply in the frame, or null for the library's default look. */
  brand?: FrameBrand | null;
  /** The user's own components, instead of the library's. Changing them needs a remount, like the library. */
  system?: FrameSystem | null;
  /** The extra states the code can show; a switch appears when there are any. The parent renders the chosen one. */
  states?: UiState[];
  state?: UiState | null;
  onState?: (s: UiState | null) => void;
  className?: string;
  /** Show only the frame, a desktop-width page scaled down to fit, with this title. */
  thumbnail?: string;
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
    async render(code, state) {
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
        post({ type: "render", id, code, state: state ?? undefined });
      });
      if (result.phase !== "superseded") setLast(result);
      return result;
    },
  }));

  useEffect(() => {
    if (system) void ready.promise.then(() => post({ type: "system", system }));
  }, [system, ready]);
  useEffect(() => {
    void ready.promise.then(() => post({ type: "theme", dark }));
  }, [dark, ready]);
  useEffect(() => {
    void ready.promise.then(() => post({ type: "brand", brand }));
  }, [brand, ready]);
  useEffect(() => {
    void ready.promise.then(() => post({ type: "select-mode", on: selecting }));
  }, [selecting, ready]);

  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setScale(e.contentRect.width / THUMB.width));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const frameProps = {
    ref: frame,
    src: FRAME_BASE + (system ? "frame-system.html" : LIBRARIES[library].frame),
    sandbox: "allow-scripts",
    onLoad: () => post({ type: "hello" }),
  };
  if (thumbnail) {
    return (
      <div ref={box} className={`relative overflow-hidden bg-white ${className}`} style={{ aspectRatio: `${THUMB.width} / ${THUMB.height}` }}>
        <iframe {...frameProps} title={thumbnail} className="absolute top-0 left-0 max-w-none origin-top-left border-0" style={{ ...THUMB, transform: `scale(${scale})` }} />
        {last && !last.ok && (
          <p role="status" className="absolute inset-0 m-0 flex items-center justify-center bg-paper p-4 text-center text-[0.875rem]">
            This draft doesn&apos;t render yet. If you pick it, it is repaired first.
          </p>
        )}
      </div>
    );
  }

  const btn = (active: boolean) =>
    `cursor-pointer px-2.5 py-1 text-[0.8125rem] font-bold transition-colors duration-200 ${active ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-ink/10"}`;
  const serious = last?.violations?.filter((v) => v.impact === "serious" || v.impact === "critical").length ?? 0;

  return (
    <section aria-label="Preview" className={`flex-1 flex-col bg-paper xl:min-h-0 ${className || "flex"}`}>
      <div className="flex min-h-12 flex-wrap items-center gap-3 border-b-2 border-ink px-4 py-2">
        <h2 className="label m-0">Preview</h2>
        <div role="group" aria-label="Viewport" className="flex divide-x-2 divide-ink border-2 border-ink">
          {(Object.keys(WIDTHS) as Viewport[]).map((v) => (
            <button key={v} type="button" aria-pressed={viewport === v} onClick={() => setViewport(v)} className={btn(viewport === v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)} className={`border-2 border-ink ${btn(dark)}`}>
          {dark ? "Dark" : "Light"}
        </button>
        {states.length > 0 && (
          <div role="group" aria-label="State" className="flex divide-x-2 divide-ink border-2 border-ink">
            {[null, ...states].map((s) => (
              <button key={s ?? "ready"} type="button" aria-pressed={state === s} disabled={!onState} onClick={() => onState?.(s)} className={btn(state === s)}>
                {s ? s[0].toUpperCase() + s.slice(1) : "Ready"}
              </button>
            ))}
          </div>
        )}
        <span role="status" className={`ml-auto font-mono text-[0.75rem] ${last && !last.ok ? "font-bold text-danger" : "text-ink/70"}`}>
          {!last ? "" : last.ok ? `rendered${last.violations?.length ? ` · ${last.violations.length} a11y issue${last.violations.length > 1 ? "s" : ""}${serious ? ` (${serious} serious)` : ""}` : ""}` : `${last.phase} error`}
        </span>
      </div>
      {/* The drafting table: the 8px lattice in faint ink, so the frame's own background reads against it. */}
      <div className="bg-lattice flex min-h-[480px] flex-1 justify-center overflow-auto p-4 [--lattice-line:rgb(11_11_15/0.07)]">
        <iframe
          {...frameProps}
          title="Generated UI preview"
          className={`h-full min-h-[480px] max-w-full border-2 bg-white transition-[width,border-color] duration-300 ease-poster ${selecting ? "border-accent outline-3 outline-accent" : "border-ink"}`}
          style={{ width: WIDTHS[viewport] }}
        />
      </div>
      {last && !last.ok && (
        <div role="alert" className="max-h-48 overflow-auto border-t-2 border-danger bg-white p-4 font-mono text-[0.75rem] whitespace-pre-wrap text-ink">
          <strong className="font-sans text-[0.875rem] text-danger">{last.phase === "compile" ? "Compile error" : "Runtime error"}:</strong> {last.message}
        </div>
      )}
    </section>
  );
}
