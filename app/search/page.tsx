import { Suspense } from "react";
import type { Metadata } from "next";
import type { ComponentRecord, PropInfo } from "@/lib/catalog";
import { ConfigError } from "@/lib/config";
import { IndexMismatchError, type SearchHit } from "@/lib/retrieve";
import { isLibraryId, LIBRARIES, LIBRARY_IDS, type LibraryId } from "@/lib/libraries";
import { getRetriever } from "@/lib/server/retriever";

export const metadata: Metadata = { title: "Search components · Design System Oracle" };

const focusRing = "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <main className="mx-auto w-full max-w-4xl p-6">
      <h1 className="text-2xl font-semibold">Search components</h1>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Hybrid search over the component library: embedding similarity plus a boost for components named in the query.
      </p>
      <Suspense fallback={<SearchForm />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function SearchForm({ q = "", library = "shadcn" }: { q?: string; library?: LibraryId }) {
  return (
    <form role="search" action="/search" className="mt-6 flex flex-wrap gap-2">
      <label htmlFor="library" className="sr-only">
        Library
      </label>
      <select id="library" name="library" defaultValue={library} className={`rounded-md border border-zinc-300 bg-transparent px-2 py-2 dark:border-zinc-700 ${focusRing}`}>
        {LIBRARY_IDS.map((id) => (
          <option key={id} value={id}>
            {LIBRARIES[id].title}
          </option>
        ))}
      </select>
      <label htmlFor="q" className="sr-only">
        Describe the UI you need
      </label>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={q}
        placeholder="settings page with a profile form and a danger zone"
        className={`flex-1 rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700 ${focusRing}`}
      />
      <button
        type="submit"
        className={`rounded-md bg-zinc-900 px-4 py-2 text-white focus-visible:ring-offset-2 dark:bg-zinc-100 dark:text-zinc-900 ${focusRing}`}
      >
        Search
      </button>
    </form>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = first(params.q)?.trim() ?? "";
  const lib = first(params.library);
  const library: LibraryId = isLibraryId(lib) ? lib : "shadcn";
  if (!q) return <SearchForm library={library} />;

  let hits: SearchHit[];
  try {
    hits = await getRetriever(library).search(q, 5);
  } catch (e) {
    if (!(e instanceof IndexMismatchError || e instanceof ConfigError)) throw e;
    return (
      <>
        <SearchForm q={q} library={library} />
        <p role="alert" className="mt-6 whitespace-pre-wrap rounded-md border border-red-300 p-4 text-sm text-red-800 dark:text-red-300">
          {e.message}
        </p>
      </>
    );
  }

  return (
    <>
      <SearchForm q={q} library={library} />
      <h2 className="sr-only">Results</h2>
      <p aria-live="polite" className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
        {hits.length} results for “{q}”
      </p>
      <ol className="mt-4 space-y-6">
        {hits.map((h) => (
          <li key={h.component.name}>
            <Result hit={h} />
          </li>
        ))}
      </ol>
    </>
  );
}

function Result({ hit }: { hit: SearchHit }) {
  const c = hit.component;
  const headingId = `r-${c.name}`;
  const example = c.examples[0];
  return (
    <article aria-labelledby={headingId} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-lg font-medium">
          <a href={c.docsUrl} className={`underline-offset-4 hover:underline ${focusRing}`}>
            {c.title}
          </a>
        </h3>
        <p className="font-mono text-sm" title="score = cosine similarity + name boost">
          score {hit.score.toFixed(3)}{" "}
          <span className="text-zinc-500">
            (cos {hit.cosine.toFixed(3)}
            {hit.boost ? ` + boost ${hit.boost.toFixed(2)}` : ""})
          </span>
        </p>
      </header>
      <p className="mt-1 text-sm">{c.description}</p>
      <p className="mt-1 font-mono text-xs text-zinc-500">
        import {"{ "}
        {c.exports.filter((e) => /^[A-Z]/.test(e)).join(", ")}
        {" }"} from &quot;{c.importPath}&quot;
        {c.radixPrimitive && <> · wraps Radix {c.radixPrimitive}</>}
      </p>
      <PropsTables component={c} />
      {example && (
        <details className="mt-3">
          <summary className={`cursor-pointer text-sm font-medium ${focusRing}`}>Example: {example.title}</summary>
          <pre tabIndex={0} className={`mt-2 max-h-80 overflow-auto rounded-md bg-zinc-100 p-3 text-xs dark:bg-zinc-900 ${focusRing}`}>
            <code>{example.code}</code>
          </pre>
        </details>
      )}
    </article>
  );
}

function PropsTables({ component }: { component: ComponentRecord }) {
  const entries = Object.entries(component.props).filter(([, props]) => props.length > 0);
  if (!entries.length) return null;
  return (
    <details className="mt-3">
      <summary className={`cursor-pointer text-sm font-medium ${focusRing}`}>
        Props ({entries.reduce((n, [, p]) => n + p.length, 0)})
      </summary>
      {entries.map(([name, props]) => (
        <PropsTable key={name} name={name} props={props} />
      ))}
    </details>
  );
}

function PropsTable({ name, props }: { name: string; props: PropInfo[] }) {
  return (
    // Focusable so keyboard users can scroll a wide table.
    <div tabIndex={0} role="region" aria-label={`${name} props`} className={`mt-2 overflow-x-auto ${focusRing}`}>
      <table className="w-full text-left text-xs">
        <caption className="py-1 text-left font-mono font-medium">{name}</caption>
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800">
            <th scope="col" className="py-1 pr-3">Prop</th>
            <th scope="col" className="py-1 pr-3">Type</th>
            <th scope="col" className="py-1 pr-3">Required</th>
            <th scope="col" className="py-1">Default</th>
          </tr>
        </thead>
        <tbody>
          {props.map((p) => (
            <tr key={p.name} className="border-b border-zinc-100 align-top dark:border-zinc-900">
              <td className="py-1 pr-3 font-mono">{p.name}</td>
              <td className="break-all py-1 pr-3 font-mono">{p.type}</td>
              <td className="py-1 pr-3">{p.required ? "yes" : "no"}</td>
              <td className="py-1 font-mono">{p.default ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
