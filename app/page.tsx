import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Design System Oracle",
  description: "Describe UI in plain language and get TSX that uses only your component library, checked and repaired until it passes.",
};

// Real requests from eval/queries.json, with the components each one should use.
const EXAMPLES = [
  { prompt: "Settings page with a profile form and a danger zone to delete the account", shadcn: ["card", "input", "label", "button", "alert-dialog"], mantine: ["card", "text-input", "button", "modal"] },
  { prompt: "Login screen with email and password fields, a remember me option and a sign in button", shadcn: ["card", "input", "label", "checkbox", "button"], mantine: ["card", "text-input", "password-input", "checkbox", "button"] },
  { prompt: "Pricing section with three plans, the middle one highlighted as most popular", shadcn: ["card", "badge", "button"], mantine: ["card", "badge", "button"] },
  { prompt: "Admin list of users with their role, status and a row actions menu, plus paging at the bottom", shadcn: ["table", "badge", "dropdown-menu", "pagination"], mantine: ["table", "badge", "menu", "pagination"] },
  { prompt: "Notification preferences where each channel can be turned on or off", shadcn: ["switch", "label", "card", "separator"], mantine: ["switch", "card", "divider"] },
  { prompt: "Analytics dashboard with KPI cards and a revenue line graph over the last 12 months", shadcn: ["card", "chart"], mantine: ["card", "stat"] },
];

// The "settings-danger-zone" request from eval/queries.json; the plan uses its expected components.
const TURN = {
  prompt: "Settings page with a profile form and a danger zone to delete the account",
  plan: [
    { part: "Profile form", components: ["card", "input", "label", "button"] },
    { part: "Danger zone", components: ["card", "alert-dialog", "button"] },
  ],
  attempts: [
    { name: "Draft", problems: 3 },
    { name: "Repair 1", problems: 1 },
    { name: "Repair 2", problems: 0 },
  ],
};

const USES = [
  { title: "Prototype in your library", body: "Turn a sentence into a screen built from shadcn/ui or Mantine, not a mock that someone has to rebuild." },
  { title: "Stay on-system", body: "Only components from the catalog, only design tokens. Raw colors and bare HTML fail the lint." },
  { title: "Follow UX guidelines", body: "Built-in rules plus IBM Carbon, GOV.UK and GitHub Primer shape structure and wording." },
  { title: "Any model", body: "Claude, or any OpenAI-compatible API: OpenAI, OpenRouter, Groq, Ollama, LM Studio." },
];

const STEPS = [
  { title: "Retrieve", body: "Hybrid search finds the components that fit the request." },
  { title: "Plan", body: "The planner splits the request into parts and picks components for each." },
  { title: "Generate", body: "One TSX file, streamed, using only the planned components." },
  { title: "Check", body: "Type check, lint, render and axe accessibility test, in the browser." },
  { title: "Repair", body: "Problems go back to the model, up to 3 times, until the count hits zero." },
];

const FIGURES = [
  { term: "shadcn/ui components", value: "61" },
  { term: "Mantine components", value: "125" },
  { term: "Library examples that render", value: "410/410" },
  { term: "Repairs per request", value: "≤ 3" },
];

export default function Landing() {
  return (
    <div className="poster" data-accent="violet">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b-2 border-ink bg-paper px-6 py-4 lg:px-8">
        <Link href="/" className="text-xl font-black tracking-tight no-underline">
          ds-oracle
        </Link>
        <nav className="flex gap-6 text-[0.9375rem] font-semibold">
          <a href="#examples" className="hidden no-underline hover:underline sm:inline">Examples</a>
          <a href="#how" className="hidden no-underline hover:underline sm:inline">How it works</a>
          <Link href="/gallery" className="no-underline hover:underline">Gallery</Link>
          <Link href="/studio" className="no-underline hover:underline">Studio</Link>
        </nav>
      </header>

      <main>
        <section className="grid grid-cols-1 border-b-2 border-ink lg:min-h-[calc(100svh-66px)] lg:grid-cols-12">
          <div className="flex min-w-0 flex-col justify-between gap-12 px-6 py-12 lg:col-span-5 lg:px-8 lg:py-16">
            <div className="flex flex-col gap-8">
              <p className="label m-0">Design System Oracle</p>
              <h1 className="m-0 text-display leading-[0.92] lg:text-[clamp(3.5rem,5.4vw,7rem)] xl:text-[clamp(4.5rem,6vw,8rem)]">
                Say it.<br />
                Ship it<br />
                on&#8209;system.
              </h1>
              <p className="m-0 max-w-[36ch] text-xl leading-normal">
                Describe a screen in plain language. Get TSX that uses only your component library, checked and repaired until it passes.
              </p>
            </div>
            <div className="flex flex-col gap-4">
              <Link href="/studio" className="btn-action">Open the studio</Link>
              <Link href="/gallery" className="text-[0.9375rem] font-bold">Or browse saved runs in the gallery</Link>
            </div>
          </div>

          {/* One turn of the pipeline, drawn from an eval request */}
          <figure className="field bg-lattice m-0 flex min-w-0 flex-col justify-center gap-6 px-6 py-12 lg:col-span-7 lg:px-12 lg:py-16">
            <p className="label m-0 text-on-accent-dim">One turn, start to finish</p>
            <div className="bg-white p-6 text-ink">
              <p className="label m-0 mb-2 text-accent-text">Request</p>
              <p className="m-0 text-title">&ldquo;{TURN.prompt}&rdquo;</p>
            </div>
            <div className="grid gap-[2px] border-2 border-on-accent bg-on-accent sm:grid-cols-2">
              <div className="flex flex-col gap-4 bg-accent p-6">
                <p className="label m-0 text-on-accent-dim">Plan · shadcn/ui</p>
                {TURN.plan.map((part) => (
                  <div key={part.part} className="flex flex-col gap-2">
                    <p className="m-0 font-bold">{part.part}</p>
                    <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                      {part.components.map((c) => (
                        <li key={c} className="tag tag-inverse font-mono normal-case tracking-normal">{c}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-4 bg-accent p-6">
                <p className="label m-0 text-on-accent-dim">Problems per attempt</p>
                <ol className="m-0 flex list-none flex-col p-0">
                  {TURN.attempts.map((a, i) => (
                    <li key={a.name} className="flex items-baseline justify-between gap-4 border-b-2 border-on-accent py-2 last:border-b-0">
                      <span className="text-[0.9375rem]">{a.name}</span>
                      <span className={`font-mono text-figure ${i === TURN.attempts.length - 1 ? "bg-on-accent px-2 text-accent" : ""}`}>{a.problems}</span>
                    </li>
                  ))}
                </ol>
                <p className="m-0 text-[0.875rem] text-on-accent-dim">Type check, lint, render and axe all pass at zero.</p>
              </div>
            </div>
            <figcaption className="text-[0.9375rem] text-on-accent-dim">
              <b className="text-on-accent">Illustrated with a request from the eval set.</b> The plan uses the components the eval expects for it.
            </figcaption>
          </figure>
        </section>

        <section className="field border-b-2 border-ink px-6 py-16 lg:px-8 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">What it&rsquo;s for</h2>
            <p className="m-0 max-w-[46ch] text-on-accent-dim lg:col-span-5">
              Generated UI is only useful if your team can keep it. The oracle writes code your design system already owns.
            </p>
          </div>
          <ul className="m-0 grid list-none border-t-2 border-on-accent p-0 sm:grid-cols-2 lg:grid-cols-4">
            {USES.map((u, i) => (
              <li key={u.title} className="flex flex-col gap-3 border-b-2 border-on-accent py-6 sm:pr-6 sm:even:pl-6 lg:border-b-0 lg:pl-6 lg:first:pl-0 lg:not-last:border-r-2 sm:odd:border-r-2 lg:odd:border-r-2">
                <span className="font-mono text-[0.875rem] text-on-accent-dim">0{i + 1}</span>
                <h3 className="m-0 text-title">{u.title}</h3>
                <p className="m-0 text-[0.9375rem] text-on-accent-dim">{u.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="examples" className="border-b-2 border-ink px-6 py-16 lg:px-8 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">Ask for a screen</h2>
            <p className="m-0 max-w-[46ch] lg:col-span-5">
              Six of the twenty requests the eval runs on, and the components each one should come back with in each library.
            </p>
          </div>
          <ul className="m-0 grid list-none gap-[2px] border-2 border-ink bg-ink p-0 md:grid-cols-2 lg:grid-cols-3">
            {EXAMPLES.map((e, i) => (
              <li key={e.prompt} className="flex flex-col gap-6 bg-paper p-6">
                <span className="font-mono text-[0.875rem] text-accent-text">{String(i + 1).padStart(2, "0")}</span>
                <p className="m-0 text-title">&ldquo;{e.prompt}&rdquo;</p>
                <dl className="m-0 mt-auto flex flex-col gap-3">
                  {(["shadcn", "mantine"] as const).map((lib) => (
                    <div key={lib} className="flex flex-col gap-2">
                      <dt className="label">{lib === "shadcn" ? "shadcn/ui" : "Mantine"}</dt>
                      <dd className="m-0 flex flex-wrap gap-1">
                        {e[lib].map((c) => (
                          <span key={c} className="border-2 border-ink px-2 py-0.5 font-mono text-[0.8125rem]">{c}</span>
                        ))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-b-2 border-ink px-6 py-16 lg:px-8 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">See it run</h2>
            <p className="m-0 max-w-[46ch] lg:col-span-5">
              Generate, repair, click an element to edit it, switch to dark mode and mobile, restore a version. Recorded against a fake model server, so the UI is a fixed example. The flow and the checks are real.
            </p>
          </div>
          <div className="border-2 border-ink">
            {/* eslint-disable-next-line @next/next/no-img-element -- animated GIF, no resizing wanted */}
            <img src="/demo.gif" width={960} height={573} alt="The studio: a request becomes a plan, code, problem counts per attempt and a live preview" className="block h-auto w-full" loading="lazy" />
          </div>
          <p className="mt-6 mb-0 text-[0.9375rem]">
            Saved runs with every attempt and its problems are in the <Link href="/gallery" className="font-bold">gallery</Link>.
          </p>
        </section>

        <section id="how" className="border-b-2 border-ink px-6 py-16 lg:px-8 lg:py-24">
          <h2 className="mb-12 text-headline">How it works</h2>
          <ol className="steps m-0 lg:grid-cols-5">
            {STEPS.map((s) => (
              <li key={s.title} className="text-base max-lg:border-b-2 max-lg:border-ink max-lg:pb-6">
                <b className="block text-lg">{s.title}</b>
                {s.body}
              </li>
            ))}
          </ol>
          <div className="mt-16 grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="label mt-0 mb-2">Problems per attempt</p>
              <p className="m-0 font-mono text-headline text-accent-text">3 → 1 → 0</p>
              <p className="mt-4 mb-0 max-w-[40ch] text-[0.9375rem]">
                The studio shows how many problems each attempt had. A result is done when the type check, lint, render and accessibility test all pass.
              </p>
            </div>
            <dl className="m-0 grid grid-cols-2 self-end border-t-2 border-ink lg:col-span-7">
              {FIGURES.map((f) => (
                <div key={f.term} className="pt-4 pr-4 pb-6">
                  <dt className="label">{f.term}</dt>
                  <dd className="m-0 mt-1 font-mono text-figure">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-ink px-6 py-16 text-paper lg:px-8 lg:py-24">
          <h2 className="mb-12 text-headline">Run it locally</h2>
          <pre className="cmd m-0">{`pnpm install
cp .env.example .env      # CHAT_PROVIDER, CHAT_MODEL, CHAT_API_KEY
pnpm vendor && pnpm ingest
pnpm dev                  # http://localhost:3000`}</pre>
          <p className="mt-8 mb-0 max-w-[70ch] text-sm text-ink-dim">
            Keys stay in server-side environment variables. Generated code only runs in a sandboxed iframe with no network access.
          </p>
        </section>
      </main>

      <footer className="field flex flex-wrap justify-between gap-x-6 gap-y-2 px-6 py-6 font-bold lg:px-8">
        <span>ds-oracle</span>
        <span>
          <Link href="/studio" className="no-underline hover:underline">Studio</Link> · <Link href="/gallery" className="no-underline hover:underline">Gallery</Link> · <Link href="/search" className="no-underline hover:underline">Search</Link>
        </span>
      </footer>
    </div>
  );
}
