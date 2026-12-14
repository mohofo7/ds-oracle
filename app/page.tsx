import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">Design System Oracle</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Describe UI in plain language and get TSX built from a real component library.
      </p>
      <p className="mt-4">
        <Link href="/search" className="underline underline-offset-4">
          Search the component library
        </Link>
      </p>
    </main>
  );
}
