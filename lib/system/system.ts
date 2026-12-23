import { z } from "zod";
import type { Catalog, ComponentRecord, Tokens } from "../catalog";
import { MAX_COLORS, MAX_COMPONENTS, MAX_EXAMPLE, MAX_EXPORTS, MAX_FILES, MAX_PROPS, MAX_SOURCE_CHARS, MAX_TEXT } from "./limits";
import type { PackageRef } from "./packages";

/** Someone's own component library as uploaded. Kept in the browser and in exported designs, never sent to the server. */
export interface System {
  /** Changes whenever the files or the import path do. */
  id: string;
  name: string;
  /** Import path of the uploaded folder, e.g. "@/components/ui". */
  base: string;
  /** Path in the folder to source text (.ts, .tsx, .css). */
  files: Record<string, string>;
}

export const SystemSchema: z.ZodType<System> = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(60),
  base: z.string().min(1).max(200),
  files: z.record(z.string().max(300), z.string()),
}).refine((s) => Object.keys(s.files).length <= MAX_FILES && Object.values(s.files).reduce((n, t) => n + t.length, 0) <= MAX_SOURCE_CHARS, "has too many or too large component files");

/** What the model gets to know: names, descriptions, props and color names. */
export interface SystemSummary {
  name: string;
  components: Pick<ComponentRecord, "name" | "title" | "description" | "importPath" | "exports" | "props" | "examples">[];
  /** Color names usable as bg-<name>; empty means shadcn's defaults. */
  colors: string[];
}

const id = z.string().min(1).max(100).regex(/^[\w$-]+$/);
const text = z.string().max(MAX_TEXT);
export const SystemSummarySchema: z.ZodType<SystemSummary> = z.object({
  name: z.string().trim().min(1).max(60),
  components: z.array(z.object({
    name: id,
    title: text,
    description: text,
    importPath: text,
    exports: z.array(id).min(1).max(MAX_EXPORTS),
    props: z.record(id, z.array(z.object({ name: text, type: text, required: z.boolean(), default: text.optional() })).max(MAX_PROPS)),
    examples: z.array(z.object({ title: text, code: z.string().max(MAX_EXAMPLE) })).max(2),
  })).min(1).max(MAX_COMPONENTS),
  colors: z.array(id).max(MAX_COLORS),
});

/** The summary as a catalog. It keeps shadcn's id: the same Tailwind rules, lint rules and preview frame apply. */
export function systemLibrary(s: SystemSummary, stock: Tokens): { catalog: Catalog; tokens: Tokens } {
  const colors = Object.fromEntries(s.colors.map((c) => [`--${c}`, ""]));
  return {
    catalog: {
      id: "shadcn", library: s.name, commit: "",
      components: s.components.map((c) => ({ ...c, subComponents: c.exports.slice(1).filter((e) => /^[A-Z]/.test(e)), radixPrimitive: null, propsSource: "ts" as const, docsUrl: "" })),
    },
    tokens: s.colors.length ? { light: colors, dark: colors } : stock,
  };
}

/** What the preview frame needs to run the components. */
export interface FrameSystem {
  id: string;
  /** Compiled (CommonJS) modules by file path; `imports` maps each require() to another module or a bundled package. */
  modules: Record<string, { code: string; imports: Record<string, { module: string } | PackageRef> }>;
  /** Import paths generated code can use, to file paths. */
  entries: Record<string, string>;
  css: string;
}

export interface SystemInfo {
  summary: SystemSummary;
  frame: FrameSystem;
  /** Files with components that can't be used, and why. */
  skipped: { file: string; reason: string }[];
}
