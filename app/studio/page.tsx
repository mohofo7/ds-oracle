import type { Metadata } from "next";
import Link from "next/link";
import { Studio } from "@/components/studio";

export const metadata: Metadata = { title: "Studio · Design System Oracle" };

export default function StudioPage() {
  return (
    <main className="flex h-dvh flex-col">
      <header className="flex items-baseline gap-4 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <h1 className="font-semibold">
          <Link href="/">Design System Oracle</Link>
        </h1>
        <Link href="/search" className="text-sm underline underline-offset-4">
          Search components
        </Link>
        <Link href="/gallery" className="text-sm underline underline-offset-4">
          Gallery
        </Link>
      </header>
      <Studio />
    </main>
  );
}
