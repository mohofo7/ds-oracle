import type { BrandKit } from "./brand/kit";
import type { UsedGuideline } from "./guidelines/types";
import type { Plan } from "./generate/prompts";
import type { LibraryId } from "./libraries";
import type { Problem } from "./validate/problems";

/** One saved run of the full pipeline (pnpm gallery), shown on /gallery without any model call. */
export interface GalleryEntry {
  id: string;
  library: LibraryId;
  /** Chat provider id, e.g. "anthropic:<model>". */
  provider: string;
  date: string;
  prompt: string;
  plan: Plan;
  /** The first draft, then each repair, with the problems validation found in it. */
  attempts: { code: string; problems: Problem[] }[];
  /** Guideline setting (off, builtin, builtin+carbon, ...) and the guidelines the generator was given. Older entries have none. */
  guidelines?: { label: string; used: UsedGuideline[] };
  /** The brand kit the run was generated with (pnpm gallery --brand); the preview applies it. */
  brand?: BrandKit;
  tokens: { input: number; output: number };
  ms: number;
}

export interface Gallery {
  entries: GalleryEntry[];
}
