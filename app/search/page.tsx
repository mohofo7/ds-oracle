import { Suspense } from "react";
import type { Metadata } from "next";
import type { ComponentRecord, PropInfo } from "@/lib/catalog";
import { ConfigError } from "@/lib/config";
import { IndexMismatchError, type SearchHit } from "@/lib/retrieve";
import { isLibraryId, LIBRARIES, LIBRARY_IDS, type LibraryId } from "@/lib/libraries";
import { getRetriever } from "@/lib/server/retriever";
import { SiteHeader } from "@/components/site-header";
import { field, select } from "@/components/studio-ui";

export const metadata: Metadata = { title: "Search components · Design System Oracle" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="poster min-h-dvh" data-accent="violet">
      <SiteHeader current="/search" />
      <main className="mx-auto w-full max-w-4xl p-6 text-[0.9375rem]">
        <h2 className="m-0 text-title text-ink">Search components</h2>
        <p className="mt-2 mb-0 text-ink/70">
          Hybrid search over the component library: embedding similarity to the request and its parts, a boost for components named in it, and credit for components the top results are used with.
        </p>
        <Suspense fallback={<SearchForm />}>
          <Results searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

function SearchForm({ q = "", library = "shadcn" }: { q?: string; library?: LibraryId }) {
  return (
    <form role="search" action="/search" className="mt-6 flex flex-wrap gap-2">
      <label htmlFor="library" className="sr-only">
        Library
      </label>
      <select id="library" name="library" defaultValue={library} className={select}>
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
        className={`min-w-0 flex-1 ${field}`}
      />
      <button type="submit" className="btn px-5 py-2.5">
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
        <p role="alert" className="mt-6 whitespace-pre-wrap border-2 border-danger bg-white p-4 text-danger">
          {e.message}
        </p>
      </>
    );
  }

  return (
    <>
      <SearchForm q={q} library={library} />
      <h2 className="sr-only">Results</h2>
      <p aria-live="polite" className="mt-4 text-ink/70">
        {hits.length} results for “{q}”
      </p>
      <ol className="m-0 mt-4 flex list-none flex-col gap-4 p-0">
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
    <article aria-labelledby={headingId} className="border-2 border-ink bg-white p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="m-0 text-lg font-black">
          <a href={c.docsUrl}>
            {c.title}
          </a>
        </h3>
        <p className="m-0 font-mono text-[0.8125rem]" title="score = cosine similarity + name boost + used with a top hit">
          score {hit.score.toFixed(3)}{" "}
          <span className="text-ink/60">
            (cos {hit.cosine.toFixed(3)}
            {hit.boost ? ` + boost ${hit.boost.toFixed(2)}` : ""}
            {hit.related ? ` + related ${hit.related.toFixed(2)}` : ""})
          </span>
        </p>
      </header>
      <p className="mt-2 mb-0">{c.description}</p>
      <p className="mt-2 mb-0 font-mono text-[0.75rem] text-ink/70">
        import {"{ "}
        {c.exports.filter((e) => /^[A-Z]/.test(e)).join(", ")}
        {" }"} from &quot;{c.importPath}&quot;
        {c.radixPrimitive && <> · wraps Radix {c.radixPrimitive}</>}
      </p>
      <PropsTables component={c} />
      {example && (
        <details className="mt-3">
          <summary className="cursor-pointer font-bold">Example: {example.title}</summary>
          <pre tabIndex={0} className="mt-2 mb-0 max-h-80 overflow-auto bg-well p-3 font-mono text-[0.75rem] text-paper focus-visible:outline-offset-[-3px]">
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
      <summary className="cursor-pointer font-bold">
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
    <div tabIndex={0} role="region" aria-label={`${name} props`} className="mt-2 overflow-x-auto">
      <table className="w-full border-collapse text-left text-[0.75rem]">
        <caption className="py-1 text-left font-mono font-medium">{name}</caption>
        <thead>
          <tr className="border-b-2 border-ink">
            <th scope="col" className="py-1 pr-3">Prop</th>
            <th scope="col" className="py-1 pr-3">Type</th>
            <th scope="col" className="py-1 pr-3">Required</th>
            <th scope="col" className="py-1">Default</th>
          </tr>
        </thead>
        <tbody>
          {props.map((p) => (
            <tr key={p.name} className="border-b border-ink/15 align-top">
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
