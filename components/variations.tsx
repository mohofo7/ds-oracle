import { useEffect, useRef } from "react";
import type { FrameBrand } from "@/lib/brand/frame";
import type { Plan } from "@/lib/generate/plan";
import { VARIATIONS } from "@/lib/generate/variations";
import type { UsedGuideline } from "@/lib/guidelines/types";
import type { LibraryId } from "@/lib/libraries";
import type { FrameSystem } from "@/lib/system/system";
import { Preview, type PreviewHandle } from "./preview";
import { button } from "./studio-ui";

/** One draft of the request, in its own layout direction. Not checked or repaired yet. */
export interface Draft {
  variation: number;
  plan: Plan | null;
  code: string;
  guidelines: UsedGuideline[];
}

function DraftCard({ draft, library, brand, system, onPick }: { draft: Draft; library: LibraryId; brand: FrameBrand | null; system: FrameSystem | null; onPick: () => void }) {
  const preview = useRef<PreviewHandle>(null);
  useEffect(() => void preview.current?.render(draft.code), [draft.code]);
  const { title } = VARIATIONS[draft.variation];
  return (
    <li className="flex flex-col border-2 border-ink bg-paper">
      <div className="flex items-center gap-2 border-b-2 border-ink p-2">
        <h3 className="m-0 mr-auto text-[0.9375rem] font-bold">{title}</h3>
        <button type="button" onClick={onPick} aria-label={`Use this layout: ${title}`} className={button}>
          Use this layout
        </button>
      </div>
      <Preview ref={preview} library={library} brand={brand} system={system} thumbnail={`Draft: ${title}`} />
    </li>
  );
}

/** The drafts side by side. Picking one continues with it; the others stay in the history. */
export function Variations({ drafts, library, brand, system, onPick }: { drafts: Draft[]; library: LibraryId; brand: FrameBrand | null; system: FrameSystem | null; onPick: (d: Draft) => void }) {
  return (
    <section aria-label="Compare layouts" className="flex flex-col bg-paper xl:col-span-2 xl:min-h-0 xl:overflow-auto">
      <div className="flex min-h-12 flex-wrap items-center gap-x-4 border-b-2 border-ink px-4 py-2">
        <h2 className="label m-0">Compare layouts</h2>
        <p className="m-0 text-[0.8125rem] text-ink/70">Drafts, not checked yet. The one you pick is checked and repaired; the others stay in the history.</p>
      </div>
      <ul className="m-0 grid list-none gap-4 p-4 md:grid-cols-3">
        {drafts.map((d) => (
          <DraftCard key={d.variation} draft={d} library={library} brand={brand} system={system} onPick={() => onPick(d)} />
        ))}
      </ul>
    </section>
  );
}
