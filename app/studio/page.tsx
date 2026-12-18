import type { Metadata } from "next";
import Link from "next/link";
import { Studio } from "@/components/studio";

export const metadata: Metadata = { title: "Studio · Design System Oracle" };

export default function StudioPage() {
  return (
    <div className="poster flex h-dvh flex-col" data-accent="violet">
      <header className="flex items-center justify-between gap-6 border-b-2 border-ink bg-paper px-4 py-3">
        <h1 className="m-0 text-xl font-black whitespace-nowrap tracking-tight">
          <Link href="/" className="inline-flex items-center gap-3 no-underline">
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny SVG, nothing to optimize */}
            <img src="/mark.svg" alt="" width={32} height={32} />
            ds-oracle
          </Link>
        </h1>
        <nav className="flex gap-4 text-[0.9375rem] font-semibold sm:gap-6">
          <Link href="/gallery" className="no-underline hover:underline">
            Gallery
          </Link>
          <Link href="/search" className="no-underline hover:underline">
            Search
          </Link>
          <Link href="/studio" aria-current="page" className="underline">
            Studio
          </Link>
        </nav>
      </header>
      <main className="flex min-h-0 flex-1 flex-col text-[0.9375rem]">
        <Studio />
      </main>
    </div>
  );
}
