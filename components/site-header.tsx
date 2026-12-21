import Link from "next/link";

const PAGES = [
  { href: "/gallery", label: "Gallery" },
  { href: "/search", label: "Search" },
  { href: "/studio", label: "Studio" },
] as const;

/** The poster-theme header of the tool pages; `current` underlines that page's link. */
export function SiteHeader({ current }: { current: (typeof PAGES)[number]["href"] }) {
  return (
    <header className="flex items-center justify-between gap-6 border-b-2 border-ink bg-paper px-4 py-3">
      <h1 className="m-0 text-xl font-black whitespace-nowrap tracking-tight">
        <Link href="/" className="inline-flex items-center gap-3 no-underline">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny SVG, nothing to optimize */}
          <img src="/mark.svg" alt="" width={32} height={32} />
          ds-oracle
        </Link>
      </h1>
      <nav className="flex gap-4 text-[0.9375rem] font-semibold sm:gap-6">
        {PAGES.map((p) =>
          p.href === current ? (
            <Link key={p.href} href={p.href} aria-current="page" className="underline">
              {p.label}
            </Link>
          ) : (
            <Link key={p.href} href={p.href} className="no-underline hover:underline">
              {p.label}
            </Link>
          ),
        )}
      </nav>
    </header>
  );
}
