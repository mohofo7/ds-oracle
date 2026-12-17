import type { Metadata } from "next";
import Link from "next/link";
import { GalleryView } from "@/components/gallery-view";
import { readGallery } from "@/lib/server/gallery";

export const metadata: Metadata = { title: "Gallery · Design System Oracle" };

/** Saved runs of the full pipeline. Rendering them makes no model calls, so the public site needs no key. */
export default function GalleryPage() {
  const { entries } = readGallery();
  return (
    <main className="flex h-dvh flex-col">
      <header className="flex items-baseline gap-4 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <h1 className="font-semibold">Design System Oracle · Gallery</h1>
        <Link href="/studio" className="text-sm underline underline-offset-4">
          Studio
        </Link>
        <Link href="/search" className="text-sm underline underline-offset-4">
          Search components
        </Link>
      </header>
      {entries.length ? (
        <GalleryView entries={[...entries].sort((a, b) => a.library.localeCompare(b.library) || a.prompt.localeCompare(b.prompt))} />
      ) : (
        <p className="p-6 text-sm">
          No saved generations yet. Run <code>pnpm gallery</code> with a chat provider configured, then commit{" "}
          <code>data/gallery.json</code>.
        </p>
      )}
    </main>
  );
}
