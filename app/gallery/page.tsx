import type { Metadata } from "next";
import Link from "next/link";
import { GalleryView } from "@/components/gallery-view";
import { SiteHeader } from "@/components/site-header";
import { readGallery } from "@/lib/server/gallery";

export const metadata: Metadata = { title: "Gallery · Design System Oracle" };

/** Saved runs of the full pipeline. Rendering them makes no model calls, so the public site needs no key. */
export default function GalleryPage() {
  const { entries } = readGallery();
  return (
    <div className="poster flex h-dvh flex-col" data-accent="violet">
      <SiteHeader current="/gallery" />
      <main className="flex min-h-0 flex-1 flex-col text-[0.9375rem]">
        {entries.length ? (
          <GalleryView entries={[...entries].sort((a, b) => a.library.localeCompare(b.library) || a.prompt.localeCompare(b.prompt))} />
        ) : (
          <p className="m-6 max-w-[60ch] border-2 border-ink bg-white p-4">
            No saved generations here yet. Try a prompt in the <Link href="/studio">Studio</Link>, or run{" "}
            <code>pnpm gallery</code> with a chat provider configured and commit <code>data/gallery.json</code>.
          </p>
        )}
      </main>
    </div>
  );
}
