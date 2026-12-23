"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brandModuleSource } from "@/lib/brand/export";
import { toFrameBrand } from "@/lib/brand/frame";
import { parseKit, summarize, type BrandKit } from "@/lib/brand/kit";
import { analyze, readComponents, type Analysis } from "@/lib/client/analysis";
import { slugify } from "@/lib/client/brand-assets";
import { deleteDesign, getDesign, getSystem, listDesigns, putDesign, putSystem, summarizeDesign, type DesignSummary, type SavedDesign, type SavedTurn, type Version } from "@/lib/client/designs";
import { designFile, parseDesignFile } from "@/lib/client/design-file";
import { downloadFile } from "@/lib/client/download";
import { prepareImage } from "@/lib/client/image";
import { IMAGE_ONLY_REQUEST, IMAGE_TYPES } from "@/lib/generate/image";
import { MAX_SOURCE_CHARS, SOURCE_ONLY_REQUEST } from "@/lib/generate/source";
import { VARIATIONS } from "@/lib/generate/variations";
import type { ChatImage } from "@/lib/providers/types";
import type { Plan } from "@/lib/generate/prompts";
import { LIBRARIES, LIBRARY_IDS, type LibraryId } from "@/lib/libraries";
import { CORPUS_IDS, SOURCE_LABELS, type CorpusId, groupBySource, type UsedGuideline } from "@/lib/guidelines/types";
import type { System, SystemInfo } from "@/lib/system/system";
import type { UiState } from "@/lib/ui-states";
import { formatProblems, isMechanical, renderProblems, repairFeedback, stateProblems, type Problem } from "@/lib/validate/problems";
import { BrandPanel } from "./brand-panel";
import { Preview, type PreviewHandle, type Selection } from "./preview";
import { SystemPanel } from "./system-panel";
import { DesignsPanel } from "./designs-panel";
import { Variations, type Draft } from "./variations";
import { button, field, off, select } from "./studio-ui";

type Event =
  | { type: "plan"; plan: Plan; unknownCandidates: string[] }
  | { type: "context"; components: string[]; guidelines: UsedGuideline[] }
  | { type: "review"; problems: Problem[] }
  | { type: "code"; delta: string }
  | { type: "done"; code: string; usage: { inputTokens: number; outputTokens: number } }
  | { type: "error"; message: string };

interface GuidelineSettings {
  builtin: boolean;
  sources: CorpusId[];
  /** Pasted by the user; kept in this tab only (sessionStorage). */
  custom: string;
}
const DEFAULT_GUIDELINES: GuidelineSettings = { builtin: true, sources: [], custom: "" };
const GUIDELINES_KEY = "dso-guidelines";
const MAX_CUSTOM = 4000;
/** The brand kit, kept in this tab only. */
const BRAND_KEY = "dso-brand";

/** The design this tab shows, so a reload reopens it. The designs themselves are in IndexedDB. */
const DESIGN_KEY = "dso-design";

interface Turn extends Omit<SavedTurn, "image"> {
  /** URL of the attached image (first user turn). */
  image?: string;
}

/** The user's own components, as uploaded and as read by the analysis worker. */
interface OwnComponents {
  source: System;
  info: SystemInfo;
}

/** Repair rounds after the first draft, as in the generation eval. */
const MAX_RETRIES = 3;
const EDIT_DEBOUNCE_MS = 600;
const SAVE_DEBOUNCE_MS = 300;
/** Sent when "Include states" is on and the design has none yet. */
const ADD_STATES = "Add loading, empty and error states.";
const EXAMPLE_REQUEST = "Settings page with a profile form and a danger zone";

const READING = "Reading your components…";
/** Value of the user's own components in the library select. */
const OWN = "own";

const primary = `btn px-5 py-2.5 disabled:hover:bg-accent ${off}`;
const checkbox = "size-4 accent-accent";
/** Opens a settings panel. The buttons grow so that every row they wrap into is full. */
const menuButton = `${button} grow justify-between`;
/** Title bar of each studio column. */
const bar = "flex min-h-12 flex-wrap items-center gap-2 border-b-2 border-ink px-4 py-2";

/** Stream one /api/generate call; returns the plan (first turn only), the final code, the guidelines the server used and, in review mode, the findings. */
async function callGenerate(body: object, accessCode: string, onDelta: (text: string) => void) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (accessCode) headers["x-access-code"] = accessCode;
  const res = await fetch("/api/generate", { method: "POST", headers, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let text = "";
  let plan: Plan | undefined;
  let guidelines: UsedGuideline[] | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const ev = JSON.parse(line) as Event;
      if (ev.type === "plan") plan = ev.plan;
      else if (ev.type === "context") guidelines = ev.guidelines;
      else if (ev.type === "review") return { plan, code: "", guidelines, problems: ev.problems };
      else if (ev.type === "code") onDelta((text += ev.delta));
      else if (ev.type === "error") throw new Error(ev.message);
      else if (ev.type === "done") return { plan, code: ev.code, guidelines, problems: [] as Problem[] };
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
  /** The user's own components, and whether this design uses them (then `library` stays "shadcn" and isn't used). */
  const [own, setOwn] = useState<OwnComponents | null>(null);
  const [useOwn, setUseOwn] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const system = useOwn ? own : null;
  const libraryTitle = system?.source.name ?? LIBRARIES[library].title;
  const [input, setInput] = useState(EXAMPLE_REQUEST);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [request, setRequest] = useState("");
  // The user's follow-ups since the request, so the guideline review never undoes what they asked for.
  const [instructions, setInstructions] = useState<string[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [code, setCode] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [used, setUsed] = useState<Analysis["used"]>([]);
  const [usedGuidelines, setUsedGuidelines] = useState<UsedGuideline[]>([]);
  const [settings, setSettings] = useState<GuidelineSettings>(DEFAULT_GUIDELINES);
  const [menuOpen, setMenuOpen] = useState(false);
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [brandOpen, setBrandOpen] = useState(false);
  const frameBrand = useMemo(() => (kit ? toFrameBrand(kit) : null), [kit]);
  const [wantCompare, setWantCompare] = useState(false);
  /** Drafts waiting for the user to pick one; the code and preview columns make room for them. */
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [wantStates, setWantStates] = useState(false);
  /** The extra states the current code can show, and the one in the preview (null: the normal screen). */
  const [codeStates, setCodeStates] = useState<UiState[]>([]);
  const [shownState, setShownState] = useState<UiState | null>(null);
  /** What the preview last rendered, so switching states renders it again without a new check. */
  const rendered = useRef<{ code: string; state: UiState | null }>({ code: "", state: null });
  const [versions, setVersions] = useState<Version[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [mentions, setMentions] = useState<Selection[]>([]);
  const [copied, setCopied] = useState(false);
  // The screenshot this UI is rebuilt from: sent with the first request and every revision, cleared by New.
  const [image, setImage] = useState<{ img: ChatImage; url: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Every thumbnail URL of this UI; chat turns may still show an earlier one, so all are revoked together.
  const imageUrls = useRef<string[]>([]);
  const revokeImages = () => imageUrls.current.splice(0).forEach((u) => URL.revokeObjectURL(u));
  useEffect(() => revokeImages, []);
  const editTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const checkId = useRef(0);
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [designsOpen, setDesignsOpen] = useState(false);
  const [designId, setDesignId] = useState<string | null>(null);
  /** The content as last saved or opened, so opening a design doesn't count as a change. */
  const lastSaved = useRef("");
  /** Bumped when a design is opened: its code is checked once its library's preview is mounted. */
  const [opened, setOpened] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(GUIDELINES_KEY) ?? "null") as Partial<GuidelineSettings> | null;
      // sessionStorage is only readable after mount (SSR renders the defaults).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setSettings({ builtin: saved.builtin ?? true, sources: (saved.sources ?? []).filter((s) => CORPUS_IDS.includes(s)), custom: String(saved.custom ?? "").slice(0, MAX_CUSTOM) });
    } catch {}
    try {
      const stored = sessionStorage.getItem(BRAND_KEY);
      if (stored) setKit(parseKit(stored));
    } catch {} // bad stored data: no kit
  }, []);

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

  function updateSettings(next: GuidelineSettings) {
    setSettings(next);
    sessionStorage.setItem(GUIDELINES_KEY, JSON.stringify(next));
  }

  /** `next` is already validated by the panel. A full storage keeps the kit for this page only. */
  function updateKit(next: BrandKit | null) {
    setKit(next);
    try {
      if (next) sessionStorage.setItem(BRAND_KEY, JSON.stringify(next));
      else sessionStorage.removeItem(BRAND_KEY);
    } catch {
      setError("Couldn't store the brand kit in this tab (storage is full). It stays active until you reload.");
    }
  }

  /** Read and use uploaded components, or remove them. Rejects when they can't be used; the current ones then stay. */
  async function updateSystem(next: System | null) {
    if (next) {
      const info = await readComponents(next);
      if (!info.summary.components.length) throw new Error(info.skipped.length ? `None of these components can run in the preview. ${info.skipped[0].file} ${info.skipped[0].reason}.` : "No React components found: nothing exports a component from a .tsx file.");
      setOwn({ source: next, info });
      setLibrary("shadcn");
    } else setOwn(null);
    setUseOwn(!!next);
    await putSystem(next).catch(() => setError("Couldn't store your components in this browser (storage is full or blocked). They stay until you reload."));
  }

  const guidelineBody = () => ({ builtin: settings.builtin, sources: settings.sources, custom: settings.custom.trim() || undefined });

  function showState(s: UiState | null) {
    setShownState(s);
    rendered.current.state = s;
    void preview.current?.render(rendered.current.code, s);
  }

  /**
   * Typecheck + lint in the worker, then render the annotated copy. Null when a newer check replaced this one.
   * With `everyState`, the loading, empty and error states are rendered and checked too.
   */
  async function check(c: string, everyState = false): Promise<Problem[] | null> {
    const id = ++checkId.current;
    clearTimeout(editTimer.current);
    let a: Analysis;
    try {
      a = await analyze(c, library, { ux: settings.builtin, brandImages: kit?.images.map((i) => i.name) ?? [], system: system?.source });
    } catch {
      a = { problems: [], used: [], states: [], annotated: c }; // No type bundle (preview:build not run): render only.
    }
    if (id !== checkId.current) return null;
    setCodeStates(a.states);
    const shown = rendered.current.state && a.states.includes(rendered.current.state) ? rendered.current.state : null;
    setShownState(shown);
    rendered.current = { code: a.annotated, state: shown };
    const render = async (s: UiState | null) => {
      const r = await preview.current!.render(a.annotated, s);
      return r.phase === "superseded" || id !== checkId.current ? null : renderProblems(r, { skipContrast: !!kit });
    };
    const base = await render(everyState ? null : shown);
    if (!base) return null;
    const all = [...a.problems, ...base];
    if (everyState && a.states.length) {
      for (const s of a.states) {
        const found = await render(s);
        if (!found) return null;
        all.push(...stateProblems(s, found, base));
      }
      if (!(await render(shown))) return null; // back to what the preview showed
    }
    setUsed(a.used);
    setProblems(all);
    return all;
  }

  function saveVersion(c: string, label: string) {
    setVersions((v) => [...v, { id: v.length + 1, label, code: c }]);
  }

  /** The current design as it is saved and exported, without its screenshot. */
  const designContent = () => ({
    title: ((request === SOURCE_ONLY_REQUEST && plan?.summary) || request || turns.find((t) => t.role === "user")?.text || "Untitled design").slice(0, 80),
    library,
    provider,
    request,
    instructions,
    plan,
    code,
    turns: turns.map((t) => ({ ...t, image: !!t.image })),
    versions,
    usedGuidelines,
    guidelines: { builtin: settings.builtin, sources: settings.sources },
  });

  /** Tells whether a design changed. The components count by id: their source is large. */
  const contentKey = (content: ReturnType<typeof designContent>) => JSON.stringify({ ...content, system: system?.source.id });

  /** Save the current design in this browser if it changed. Runs after each change, and before another design replaces it. */
  function saveDesign() {
    if (!code) return;
    const content = designContent();
    const key = contentKey(content);
    if (key === lastSaved.current) return;
    lastSaved.current = key;
    const design: SavedDesign = { ...content, id: designId ?? crypto.randomUUID(), updated: Date.now(), image: image?.img, system: system?.source };
    setDesignId(design.id);
    sessionStorage.setItem(DESIGN_KEY, design.id);
    putDesign(design).then(
      () => setDesigns((all) => [summarizeDesign(design), ...all.filter((d) => d.id !== design.id)]),
      () => {
        lastSaved.current = "";
        setError("Couldn't save this design in the browser (storage is full or blocked). It is lost when you close or reload the page.");
      },
    );
  }

  useEffect(() => {
    if (busy) return; // a running turn is saved when it ends; until then the last saved state stands
    const t = setTimeout(saveDesign, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveDesign reads exactly this state
  }, [busy, turns, versions, code, plan, request, instructions, library, provider, usedGuidelines, settings, image, system]);

  /** Replace what the studio shows with a saved or imported design. */
  async function openDesign(d: Omit<SavedDesign, "title" | "updated" | "id"> & { id: string | null }) {
    let read = d.system?.id === own?.source.id ? own : null;
    if (d.system && !read) {
      setBusy(READING);
      try {
        read = { source: d.system, info: await readComponents(d.system) };
      } finally {
        setBusy(null);
      }
    }
    reset();
    // Shown for this design; the components uploaded last stay the stored ones.
    if (read) setOwn(read);
    setUseOwn(!!d.system);
    const url = d.image && `data:${d.image.mediaType};base64,${d.image.data}`;
    setLibrary(d.library);
    setProvider(d.provider);
    setRequest(d.request);
    setInstructions(d.instructions);
    setPlan(d.plan);
    setCode(d.code);
    setTurns(d.turns.map((t) => ({ ...t, image: t.image ? url : undefined })));
    setVersions(d.versions);
    setUsedGuidelines(d.usedGuidelines);
    // Pasted guidelines are never saved with a design, so the ones in this tab stay.
    setSettings((s) => ({ ...s, ...d.guidelines }));
    setImage(d.image && url ? { img: d.image, url } : null);
    setInput("");
    setDesignId(d.id);
    if (d.id) sessionStorage.setItem(DESIGN_KEY, d.id);
    setDesignsOpen(false);
    setOpened((n) => n + 1);
  }

  async function openSaved(id: string) {
    try {
      const d = await getDesign(id);
      if (d) await openDesign(d);
    } catch {
      setError("Couldn't open the saved design.");
    }
  }

  /** Open an exported design as a new copy, so importing never overwrites a saved one. */
  async function importDesign(file: File) {
    try {
      await openDesign({ ...(await parseDesignFile(file)), id: null });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const id = sessionStorage.getItem(DESIGN_KEY);
    void (async () => {
      try {
        const source = await getSystem();
        if (source) {
          setBusy(READING); // nothing may start with the wrong library in the meantime
          const info = await readComponents(source);
          setOwn((current) => current ?? { source, info });
          if (!id) setUseOwn(true);
        }
      } catch {} // blocked storage, or no type bundle: the user can upload them again
      setBusy(null);
      if (id) await openSaved(id);
    })();
    listDesigns().then(setDesigns, () => {}); // storage blocked: saving reports it
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load
  }, []);

  useEffect(() => {
    if (!opened) return;
    // A saved design is unchanged so far; an imported one has no id yet and still needs saving.
    if (designId) lastSaved.current = contentKey(designContent());
    void check(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a design was opened
  }, [opened]);

  async function removeDesign(d: DesignSummary) {
    if (!confirm(`Delete "${d.title}"? This can't be undone.`)) return;
    try {
      await deleteDesign(d.id);
    } catch {
      return setError("Couldn't delete the design.");
    }
    setDesigns((all) => all.filter((x) => x.id !== d.id));
    if (d.id === designId) reset(false);
  }

  function exportDesign() {
    const d = designContent();
    downloadFile(`${slugify(d.title) || "design"}.design.json`, designFile({ ...d, image: image?.img, system: system?.source }), "application/json");
  }

  async function attach(file: File | undefined) {
    if (!file || plan || busy) return;
    try {
      const img = await prepareImage(file);
      const url = URL.createObjectURL(file);
      imageUrls.current.push(url);
      setImage({ img, url });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const removeImage = () => setImage(null);

  /** Code without a plan is a screen the user pasted: the first turn rebuilds it instead of starting from nothing. */
  const fixing = !plan && !!code.trim() && !busy;

  const addingStates = !!plan && wantStates && !codeStates.length;

  /** An image or a pasted screen already decides the layout, so there is nothing to compare. */
  const canCompare = !plan && !image && !fixing;
  const comparing = wantCompare && canCompare;

  const canSend = (text: string) => !drafts.length && (text.trim().length >= 3 || (!text.trim() && addingStates) || (!plan && (!!image || fixing)));

  /** What every model call of a turn carries. */
  const requestBody = () => ({
    provider: providers.includes(provider) ? provider : undefined,
    library,
    system: system?.info.summary,
    guidelines: guidelineBody(),
    brand: kit ? summarize(kit) : undefined,
    states: wantStates || codeStates.length > 0 || undefined,
  });

  /** Validate the code, and feed problems back to the model until clean or out of retries. Then report the turn and save the version. */
  async function refine({ first, code: c, plan: p, request: req, asked, seen, body, img, label, before, keep }: {
    first: boolean;
    code: string;
    plan: Plan | null;
    request: string;
    /** The user's follow-ups, which the review and the repairs must not undo. */
    asked: string[];
    seen: UsedGuideline[];
    body: ReturnType<typeof requestBody>;
    img?: ChatImage;
    /** Name of the version this turn makes. */
    label: string;
    /** Said before the result in the chat. */
    before: string;
    /** Called with each complete version of the code, so a later failure can go back to it. */
    keep: (code: string) => void;
  }) {
    const attempts: number[] = [];
    const guidelineAttempts: number[] = [];
    const anyGuidelines = () => settings.builtin || settings.sources.length > 0 || !!settings.custom.trim() || seen.length > 0;
    for (let i = 0; ; i++) {
      setBusy(i === 0 ? "Checking…" : `Checking repair ${i}…`);
      let found = (await check(c, true)) ?? [];
      // Review only clean code, and never on the last attempt: its findings could not be repaired.
      if (!found.some(isMechanical) && i < MAX_RETRIES && p && anyGuidelines()) {
        setBusy(i === 0 ? "Reviewing against the guidelines…" : `Reviewing repair ${i}…`);
        try {
          const review = await callGenerate({ prompt: req, ...body, review: { plan: p, code: c, instructions: asked } }, accessCode, setCode);
          found = [...found, ...review.problems];
          setProblems(found);
        } catch {} // a failed review means no findings, never a failed turn
      }
      attempts.push(found.filter(isMechanical).length);
      guidelineAttempts.push(found.filter((f) => !isMechanical(f)).length);
      if (!found.length || i >= MAX_RETRIES) break;
      setBusy(`Fixing ${found.length} problem${found.length > 1 ? "s" : ""} (repair ${i + 1} of ${MAX_RETRIES})…`);
      const r = await callGenerate({ prompt: req, ...body, image: img, revise: { plan: p, code: c, feedback: repairFeedback(formatProblems(found), asked) } }, accessCode, setCode);
      seen = r.guidelines ?? seen;
      c = r.code;
      keep(c);
      setCode(c);
    }
    setUsedGuidelines(seen);
    const left = attempts.at(-1)!;
    const gLeft = guidelineAttempts.at(-1)!;
    const summary = first && p ? `${p.summary.replace(/[^.!?]$/, "$&.")} ` : "";
    setTurns((t) => [
      ...t,
      { role: "assistant", text: `${summary}${before}${left ? `${left} problem${left > 1 ? "s" : ""} left after ${MAX_RETRIES} repairs.` : "No problems found."}${gLeft ? ` ${gLeft} guideline finding${gLeft > 1 ? "s" : ""} left.` : ""}`, attempts, guidelineAttempts },
    ]);
    saveVersion(c, label.slice(0, 60));
  }

  /** Write one draft per layout direction, at the same time, for the user to choose from. */
  async function compare(instruction: string) {
    let done = 0;
    const progress = () => setBusy(`Writing ${VARIATIONS.length} layouts (${done} ready)…`);
    progress();
    const results = await Promise.allSettled(
      VARIATIONS.map(async (_, variation): Promise<Draft> => {
        const r = await callGenerate({ prompt: instruction, ...requestBody(), variation }, accessCode, () => {});
        done++;
        progress();
        return { variation, plan: r.plan ?? null, code: r.code, guidelines: r.guidelines ?? [] };
      }),
    );
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.find((r) => r.status === "rejected");
    if (!ok.length) throw failed!.reason;
    if (failed) setError(`${results.length - ok.length} of ${results.length} layouts failed: ${failed.reason instanceof Error ? failed.reason.message : String(failed.reason)}`);
    // The drafts go into the history at once, so a reload before the choice loses nothing.
    setVersions(ok.map((d, i) => ({ id: i + 1, label: `Draft: ${VARIATIONS[d.variation].title}`, code: d.code })));
    setRequest(instruction);
    setPlan(ok[0].plan);
    setCode(ok[0].code);
    setUsedGuidelines(ok[0].guidelines);
    setDrafts(ok);
  }

  async function pick(d: Draft) {
    const { title } = VARIATIONS[d.variation];
    setDrafts([]);
    setError(null);
    setPlan(d.plan);
    setCode(d.code);
    setTurns((t) => [...t, { role: "user", text: `Use the layout "${title}"` }]);
    let good = d.code;
    try {
      await refine({ first: true, code: d.code, plan: d.plan, request, asked: [], seen: d.guidelines, body: requestBody(), label: title, before: "", keep: (x) => (good = x) });
    } catch (err) {
      setCode(good);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend(input) || busy) return;
    const instruction = input.trim() || (addingStates ? ADD_STATES : "");
    const first = !plan;
    const source = fixing ? code : undefined;
    if (source && source.trim().length > MAX_SOURCE_CHARS) {
      return setError(`This file is too long to fix in one go (${source.trim().length.toLocaleString("en")} characters, the limit is ${MAX_SOURCE_CHARS.toLocaleString("en")}). Paste a smaller part of the screen.`);
    }
    const scoped = first ? instruction : followUp(instruction, mentions) + (addingStates && instruction !== ADD_STATES ? `\nAlso: ${ADD_STATES}` : "");
    setTurns((t) => [...t, { role: "user", text: mentions.length && !first ? `${instruction} (on ${mentions.map(mention).join(", ")})` : source ? `Fix this screen${instruction && `: ${instruction}`}` : instruction, image: first ? image?.url : undefined }]);
    setInput("");
    setError(null);
    setMentions([]);
    setSelecting(false);
    let good = code; // what the editor goes back to when a call fails halfway through streaming
    try {
      if (comparing) return await compare(instruction);
      let before = "";
      if (source) {
        setBusy("Checking your screen…");
        const found = (await check(source))?.filter(isMechanical).length;
        if (found) before = `Your screen had ${found} problem${found > 1 ? "s" : ""}. `;
        if (versions.at(-1)?.code !== source) saveVersion(source, "Your screen");
      }
      let p = plan;
      let req = request;
      const asked = first ? [] : [...instructions, instruction].slice(-20);
      setInstructions(asked);
      let c: string;
      let seen: UsedGuideline[] = usedGuidelines; // a follow-up that returns none keeps the previous turn's
      const body = requestBody();
      const img = image?.img; // never sent with review calls
      setBusy(first ? "Planning and writing…" : "Applying the change…");
      if (first) {
        const r = await callGenerate({ prompt: instruction, ...body, image: img, source }, accessCode, setCode);
        seen = r.guidelines ?? seen;
        p = r.plan ?? null;
        req = instruction || (source ? SOURCE_ONLY_REQUEST : IMAGE_ONLY_REQUEST); // review calls carry no image, so they need the text
        c = r.code;
        setPlan(p);
        setRequest(req);
      } else {
        const r = await callGenerate({ prompt: req, ...body, image: img, revise: { plan: p, code, feedback: scoped } }, accessCode, setCode);
        seen = r.guidelines ?? seen;
        c = r.code;
      }
      setCode(c);
      good = c;
      await refine({ first, code: c, plan: p, request: req, asked, seen, body, img, label: instruction || (source ? "Fixed" : "From image"), before, keep: (x) => (good = x) });
    } catch (err) {
      setCode(good);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function edit(next: string) {
    // The example request isn't about the screen the user just pasted.
    if (!plan && !code && input === EXAMPLE_REQUEST) setInput("");
    setCode(next);
    clearTimeout(editTimer.current);
    editTimer.current = setTimeout(() => void check(next), EDIT_DEBOUNCE_MS);
  }

  function restore(v: Version) {
    setCode(v.code);
    void check(v.code);
  }

  /** Start fresh. The current design stays in My designs unless `keep` is false. */
  function reset(keep = true) {
    if (keep) saveDesign();
    clearTimeout(editTimer.current);
    checkId.current++; // drop a check that is still running
    lastSaved.current = "";
    setDesignId(null);
    sessionStorage.removeItem(DESIGN_KEY);
    setDrafts([]);
    setTurns([]);
    setPlan(null);
    setRequest("");
    setInstructions([]);
    setCode("");
    setProblems([]);
    setUsed([]);
    setCodeStates([]);
    setShownState(null);
    rendered.current = { code: "", state: null };
    setUsedGuidelines([]);
    setVersions([]);
    setMentions([]);
    setSelecting(false);
    setError(null);
    setImage(null);
    revokeImages();
  }

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const reasonFor = (name: string) => plan?.parts.filter((p) => p.components.includes(name)).map((p) => `${p.name}: ${p.reason}`) ?? [];
  const unsaved = code && code !== versions.at(-1)?.code;

  return (
    <div className="grid min-h-0 flex-1 gap-[2px] overflow-auto bg-ink xl:grid-cols-[minmax(300px,1fr)_minmax(320px,1.3fr)_minmax(360px,1.7fr)]">
      <section aria-label="Chat" className="flex flex-col bg-paper xl:min-h-0 xl:overflow-y-auto">
        <div className={bar}>
          <h2 className="label m-0 mr-auto">Chat</h2>
          <button type="button" aria-expanded={designsOpen} aria-controls="designs-panel" onClick={() => setDesignsOpen(!designsOpen)} className={button}>
            My designs{designs.length > 0 && ` (${designs.length})`}
          </button>
        </div>
        {designsOpen && <DesignsPanel designs={designs} currentId={designId} disabled={!!busy} onOpen={(id) => void openSaved(id)} onDelete={(d) => void removeDesign(d)} onExport={code ? exportDesign : undefined} onImport={(f) => void importDesign(f)} />}
        <ol className="m-0 flex min-h-56 flex-1 list-none flex-col gap-3 p-4 xl:overflow-auto" aria-live="polite">
          {turns.length === 0 && !busy && (
            <li className="flex flex-col gap-2 text-ink/70">
              <p className="m-0 text-title text-ink">Describe a screen.</p>
              <p className="m-0 max-w-[44ch]">
                It is planned, written with {libraryTitle} components only, then checked and repaired until the problem count hits zero.
              </p>
              <p className="m-0 max-w-[44ch]">Already have a screen? Paste its code into the Code panel to see what breaks the design system, then fix it.</p>
            </li>
          )}
          {turns.map((t, i) => (
            <li key={i} className={t.role === "user" ? "max-w-[85%] self-end bg-ink px-3 py-2 text-paper" : "flex max-w-[95%] flex-col gap-1"}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL, next/image cannot load it */}
              {t.image && <img src={t.image} alt="Attached image" className="mb-2 block max-h-24 border-2 border-paper" />}
              {t.text}
              {t.attempts && t.attempts.length > 1 && (
                <span className="font-mono text-[0.75rem] text-ink/70">
                  Problems per attempt: {t.attempts.join(" → ")}
                  {t.guidelineAttempts?.some(Boolean) && ` (guidelines: ${t.guidelineAttempts.join(" → ")})`}
                </span>
              )}
            </li>
          ))}
          {drafts.length > 0 && <li className="font-bold text-accent-text">Pick a layout to continue.</li>}
          {busy && (
            <li className="flex items-center gap-2 font-bold text-accent-text">
              <span aria-hidden="true" className="block size-2.5 animate-pulse bg-accent motion-reduce:animate-none" />
              {busy}
            </li>
          )}
        </ol>
        <div className="flex flex-col gap-5 border-t-2 border-ink px-4 py-5">
          {error && (
            <p role="alert" className="m-0 border-2 border-danger bg-white p-3 text-danger">
              {error}
            </p>
          )}
          {access === "off" && (
            <p className="m-0 border-2 border-ink bg-white p-3">
              Live generation is off on this site, so it makes no model calls.{" "}
              <Link href="/gallery" className="font-bold">
                Browse saved generations
              </Link>{" "}
              to see the prompt, plan, repairs and live preview of real runs.
            </p>
          )}
          {access === "code" && (
            <p className="m-0 flex flex-col gap-1.5">
              <label htmlFor="access-code" className="font-bold">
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
                className={field}
              />
              <span id="access-code-help" className="text-[0.8125rem] text-ink/70">
                Live generation needs a code from the owner. Without one, see the <Link href="/gallery" className="font-bold text-ink">gallery</Link>.
              </span>
            </p>
          )}
          <form onSubmit={send} className="flex flex-col gap-2">
            <label htmlFor="prompt" className="font-bold">
              {plan ? "Ask for a change" : fixing ? "Anything else to change? (optional)" : "Describe the UI"}
            </label>
            {mentions.length > 0 && (
              <ul aria-label="Mentioned components" className="m-0 flex list-none flex-wrap gap-1 p-0">
                {mentions.map((m) => (
                  <li key={m.line + m.name} className="flex items-center gap-1 bg-accent py-0.5 pr-0.5 pl-2 font-mono text-[0.75rem] text-on-accent" title={[m.props, m.text && `"${m.text}"`].filter(Boolean).join(" · ")}>
                    {mention(m)}
                    {m.text && <span className="max-w-32 truncate text-on-accent-dim">&quot;{m.text}&quot;</span>}
                    <button type="button" aria-label={`Remove ${mention(m)}`} onClick={() => setMentions((all) => all.filter((x) => x !== m))} className="cursor-pointer px-1.5 font-sans font-bold hover:bg-accent-deep">
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {image && !plan && (
              <div className="flex items-start gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL, next/image cannot load it */}
                <img src={image.url} alt="Attached image" className="block max-h-24 border-2 border-ink" />
                <button type="button" onClick={removeImage} disabled={!!busy} className={button}>
                  Remove image
                </button>
              </div>
            )}
            <textarea
              id="prompt"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.currentTarget.form?.requestSubmit()}
              onPaste={(e) => {
                const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
                if (file && !plan) {
                  e.preventDefault();
                  void attach(file);
                }
              }}
              onDragOver={(e) => !plan && e.dataTransfer.types.includes("Files") && e.preventDefault()}
              onDrop={(e) => {
                if (plan || !e.dataTransfer.files.length) return;
                e.preventDefault();
                void attach(e.dataTransfer.files[0]);
              }}
              placeholder={plan || fixing ? undefined : "Describe the UI, or attach, paste or drop a screenshot"}
              rows={3}
              className={`${field} resize-y`}
            />
            <div className="mt-1 flex flex-wrap gap-3">
              <button type="submit" disabled={!!busy || access === "off" || !canSend(input)} className={primary}>
                {plan ? "Send" : fixing ? "Fix this screen" : "Generate"}
              </button>
              {!plan && (
                <>
                  <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-label="Image file" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" disabled={!!busy} onClick={() => fileInput.current?.click()} className={button}>
                    {image ? "Replace image" : "Attach image"}
                  </button>
                </>
              )}
              {plan && (
                <button type="button" aria-pressed={selecting} disabled={!!busy} onClick={() => setSelecting(!selecting)} className={button}>
                  {selecting ? "Done picking" : "Pick elements"}
                </button>
              )}
              {(plan || code) && (
                <button type="button" disabled={!!busy} onClick={() => reset()} className={button}>
                  New
                </button>
              )}
            </div>
            <div className="mt-4 flex flex-col items-start gap-3 text-[0.8125rem]">
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                <label className="flex items-center gap-2 font-bold" title={plan ? "Start a new UI (New) to switch library" : undefined}>
                  Library
                  <select
                    value={system ? OWN : library}
                    onChange={(e) => {
                      setUseOwn(e.target.value === OWN);
                      setLibrary(e.target.value === OWN ? "shadcn" : (e.target.value as LibraryId));
                    }}
                    disabled={!!busy || !!plan} className={select}>
                    {LIBRARY_IDS.map((id) => (
                      <option key={id} value={id}>
                        {LIBRARIES[id].title}
                      </option>
                    ))}
                    {own && <option value={OWN}>{own.source.name}</option>}
                  </select>
                </label>
                {providers.length > 1 && (
                  <label className="flex items-center gap-2 font-bold">
                    Model
                    <select value={provider} onChange={(e) => setProvider(e.target.value)} disabled={!!busy} className={select}>
                      {providers.map((id, i) => (
                        <option key={id} value={i === 0 ? "" : id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {canCompare && (
                <label className="flex items-center gap-2 font-bold" title="Three drafts at once to choose from. Uses about three times the tokens for the first draft.">
                  <input type="checkbox" className={checkbox} checked={wantCompare} disabled={!!busy} onChange={(e) => setWantCompare(e.target.checked)} />
                  Compare 3 layouts
                </label>
              )}
              {!codeStates.length && (
                <label className="flex items-center gap-2 font-bold" title="Also write loading, empty and error versions of the screen. Takes longer and uses more tokens.">
                  <input type="checkbox" className={checkbox} checked={wantStates} disabled={!!busy} onChange={(e) => setWantStates(e.target.checked)} />
                  Include loading, empty and error states
                </label>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-ink/15 pt-5 text-[0.8125rem]">
              <button type="button" aria-expanded={systemOpen} aria-controls="system-menu" onClick={() => setSystemOpen(!systemOpen)} className={menuButton}>
                Your components
                <span aria-hidden="true" className={`inline-block transition-transform duration-200 ${systemOpen ? "rotate-180" : ""}`}>
                  ▾
                </span>
              </button>
              <button type="button" aria-expanded={menuOpen} aria-controls="guidelines-menu" onClick={() => setMenuOpen(!menuOpen)} className={menuButton}>
                Guidelines
                <span aria-hidden="true" className={`inline-block transition-transform duration-200 ${menuOpen ? "rotate-180" : ""}`}>
                  ▾
                </span>
              </button>
              <button type="button" aria-expanded={brandOpen} aria-controls="brand-menu" onClick={() => setBrandOpen(!brandOpen)} className={menuButton}>
                Brand
                <span aria-hidden="true" className={`inline-block transition-transform duration-200 ${brandOpen ? "rotate-180" : ""}`}>
                  ▾
                </span>
              </button>
            </div>
            {systemOpen && plan && <p className="m-0 text-[0.8125rem] text-ink/70">Start a new UI (New) to change your components.</p>}
            {systemOpen && <SystemPanel system={own?.source ?? null} info={own?.info ?? null} onChange={updateSystem} disabled={!!busy || !!plan} />}
            {brandOpen && <BrandPanel kit={kit} onChange={updateKit} disabled={!!busy} />}
            {menuOpen && (
              <div id="guidelines-menu" className="flex flex-col gap-2 border-2 border-ink bg-white p-3 text-[0.875rem]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className={checkbox} checked={settings.builtin} onChange={(e) => updateSettings({ ...settings, builtin: e.target.checked })} />
                  {SOURCE_LABELS.builtin}
                </label>
                {CORPUS_IDS.map((id) => (
                  <label key={id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className={checkbox}
                      checked={settings.sources.includes(id)}
                      onChange={(e) => updateSettings({ ...settings, sources: e.target.checked ? [...settings.sources, id] : settings.sources.filter((s) => s !== id) })}
                    />
                    {SOURCE_LABELS[id]}
                  </label>
                ))}
                <label htmlFor="guidelines-custom" className="mt-2 font-bold">
                  Your guidelines
                </label>
                <textarea
                  id="guidelines-custom"
                  value={settings.custom}
                  maxLength={MAX_CUSTOM}
                  rows={4}
                  onChange={(e) => updateSettings({ ...settings, custom: e.target.value })}
                  aria-describedby="guidelines-help"
                  className={`${field} resize-y text-[0.875rem]`}
                />
                <span id="guidelines-help" className="text-[0.8125rem] text-ink/70">
                  Up to {MAX_CUSTOM} characters, kept in this tab only. Repo guidelines are always used.
                </span>
              </div>
            )}
          </form>
        </div>
        {(used.length > 0 || usedGuidelines.length > 0) && (
          <section aria-label="Components and guidelines used" className="border-t-2 border-ink p-4">
            <h2 className="label m-0 mb-3">Components and guidelines used</h2>
            <ul className="m-0 flex list-none flex-col p-0">
              {used.map((u) => (
                <li key={u.name} className="border-b border-ink/15 py-1.5 last:border-b-0">
                  {u.docsUrl ? (
                    <a href={u.docsUrl} target="_blank" rel="noreferrer" className="font-mono text-[0.875rem] font-bold">
                      {u.title}
                    </a>
                  ) : (
                    <span className="font-mono text-[0.875rem] font-bold">{u.title}</span>
                  )}
                  {reasonFor(u.name).map((r) => (
                    <span key={r} className="block text-[0.8125rem] text-ink/70">
                      {r}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
            {groupBySource(usedGuidelines).map(([source, items]) => (
              <div key={source} className="mt-3">
                <h3 className="m-0 mb-1 text-[0.8125rem] font-bold">{SOURCE_LABELS[source as keyof typeof SOURCE_LABELS]}</h3>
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
        {versions.length > 0 && (
          <section aria-label="History" className="border-t-2 border-ink p-4">
            <h2 className="label m-0 mb-2">History</h2>
            <ol className="m-0 flex list-none flex-col p-0">
              {versions.map((v) => (
                <li key={v.id} className="flex items-center gap-3 border-b border-ink/15 py-1.5 last:border-b-0">
                  <span className="font-mono text-[0.8125rem] font-bold">v{v.id}</span>
                  <span className="min-w-0 flex-1 truncate">{v.label}</span>
                  {v.code === code ? (
                    <span className="tag">Current</span>
                  ) : (
                    <button type="button" disabled={!!busy || drafts.length > 0} onClick={() => restore(v)} className={button} aria-label={`Restore version ${v.id}`}>
                      Restore
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </section>

      {drafts.length > 0 && !busy && <Variations drafts={drafts} library={library} brand={frameBrand} system={system?.info.frame ?? null} onPick={(d) => void pick(d)} />}

      <section aria-label="Code" className={`min-h-[420px] flex-col bg-paper ${drafts.length ? "hidden" : "flex"}`}>
        <div className={bar}>
          <h2 className="label m-0 mr-auto">Code</h2>
          <button type="button" disabled={!code || !!busy || !unsaved} onClick={() => saveVersion(code, "Manual edit")} className={button}>
            Save version
          </button>
          <button type="button" disabled={!code} onClick={() => void copy()} className={button}>
            {copied ? "Copied" : "Copy"}
          </button>
          <button type="button" disabled={!code} onClick={() => downloadFile("Generated.tsx", code)} className={button}>
            Download .tsx
          </button>
          {kit && (
            <button type="button" onClick={() => downloadFile("brand.tsx", brandModuleSource(kit, library))} className={button}>
              Download brand.tsx
            </button>
          )}
        </div>
        <textarea
          aria-label="Generated code"
          value={code}
          onChange={(e) => edit(e.target.value)}
          readOnly={!!busy}
          spellCheck={false}
          wrap="off"
          placeholder="Generated code appears here. To fix a screen you already have, paste its code."
          className="min-h-[320px] flex-1 resize-none bg-well p-4 font-mono text-[0.8125rem] leading-relaxed text-paper [font-variant-ligatures:none] caret-on-accent-dim placeholder:text-ink-dim focus-visible:outline-offset-[-3px]"
        />
        {problems.length > 0 && (
          <section aria-label="Problems" className="max-h-48 overflow-auto border-t-2 border-ink bg-white p-4">
            <h3 className="m-0 mb-2 flex items-center gap-2 text-[0.875rem] font-bold">
              <span className="bg-accent px-1.5 font-mono text-on-accent">{problems.length}</span>
              problem{problems.length > 1 ? "s" : ""}
            </h3>
            <pre className="m-0 font-mono text-[0.75rem] leading-relaxed whitespace-pre-wrap">{formatProblems(problems)}</pre>
          </section>
        )}
      </section>

      <Preview
        key={system?.source.id ?? library}
        system={system?.info.frame ?? null}
        ref={preview}
        library={library}
        brand={frameBrand}
        className={drafts.length ? "hidden" : "flex"}
        states={codeStates}
        state={shownState}
        onState={busy ? undefined : showState}
        selecting={selecting}
        onSelect={(s) => setMentions((all) => (all.some((x) => x.line === s.line && x.name === s.name) ? all : [...all, s]))}
      />
    </div>
  );
}
