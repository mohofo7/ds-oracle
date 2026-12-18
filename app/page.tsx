import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Design System Oracle",
  description: "Describe UI in plain language and get TSX that uses only your component library, checked and repaired until it passes.",
};

// Real requests from eval/queries.json, with the components each one should use.
const EXAMPLES = [
  { wire: "settings", prompt: "Settings page with a profile form and a danger zone to delete the account", shadcn: ["card", "input", "label", "button", "alert-dialog"], mantine: ["card", "text-input", "button", "modal"] },
  { wire: "login", prompt: "Login screen with email and password fields, a remember me option and a sign in button", shadcn: ["card", "input", "label", "checkbox", "button"], mantine: ["card", "text-input", "password-input", "checkbox", "button"] },
  { wire: "pricing", prompt: "Pricing section with three plans, the middle one highlighted as most popular", shadcn: ["card", "badge", "button"], mantine: ["card", "badge", "button"] },
  { wire: "table", prompt: "Admin list of users with their role, status and a row actions menu, plus paging at the bottom", shadcn: ["table", "badge", "dropdown-menu", "pagination"], mantine: ["table", "badge", "menu", "pagination"] },
  { wire: "toggles", prompt: "Notification preferences where each channel can be turned on or off", shadcn: ["switch", "label", "card", "separator"], mantine: ["switch", "card", "divider"] },
  { wire: "dashboard", prompt: "Analytics dashboard with KPI cards and a revenue line graph over the last 12 months", shadcn: ["card", "chart"], mantine: ["card", "stat"] },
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

// Illustrative retrieval scores for the danger-zone request.
const RETRIEVED: [string, number][] = [["alert-dialog", 92], ["card", 84], ["button", 77], ["input", 70], ["label", 61]];
// What the checks found on the first draft of that request (3 problems).
const CHECKS: [string, number][] = [["tsc", 1], ["eslint", 2], ["render", 0], ["axe", 0]];

function Stage({ n, title, body, children }: { n: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-4 bg-paper p-5 text-ink">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="m-0 text-title">{title}</h3>
        <span className="font-mono text-[0.8125rem] text-accent-text">{n}</span>
      </div>
      {children}
      <p className="m-0 mt-auto text-[0.9375rem]">{body}</p>
    </li>
  );
}

const SAMPLE_TSX = `import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogTrigger, /* … */ } from "@/components/ui/alert-dialog";

export default function Settings() {
  return (
    <div className="mx-auto grid max-w-xl gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>This is how others see you.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Label htmlFor="name">Name</Label>
          <Input id="name" defaultValue="Ada Lovelace" />
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" />
          <Button>Save changes</Button>
        </CardContent>
      </Card>
      <Card className="border-destructive">
        {/* Danger zone: AlertDialog asks before deleting */}
      </Card>
    </div>
  );
}`;

function ShowCard({ title, sub, danger, children }: { title: string; sub: string; danger?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col gap-4 rounded-xl border bg-white p-5 shadow-sm ${danger ? "border-[#fca5a5]" : "border-[#e4e4e7]"}`}>
      <div>
        <p className={`m-0 font-semibold ${danger ? "text-[#dc2626]" : ""}`}>{title}</p>
        <p className="m-0 text-sm text-[#71717a]">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function ShowField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <span className="rounded-md border border-[#e4e4e7] px-3 py-2 text-sm">{value}</span>
    </div>
  );
}

const RUN = ["Generate a screen from a request", "Watch the repair loop hit zero", "Click an element to edit it", "Switch to dark mode and mobile", "Restore an earlier version"];

const WIRE_BOX = "flex aspect-[16/10] flex-col gap-1.5 border-2 border-ink bg-white p-3";
const Bar = ({ w = "w-full", c = "bg-ink/15", h = "h-2" }: { w?: string; c?: string; h?: string }) => <span className={`block ${h} ${w} ${c}`} />;
const Btn = ({ w = "w-16" }: { w?: string }) => <span className={`block h-4 ${w} bg-accent`} />;

/** A block wireframe of an example request, drawn in theme colors. */
function Wire({ kind }: { kind: string }) {
  const box = (children: React.ReactNode) => <div className={WIRE_BOX} aria-hidden="true">{children}</div>;
  switch (kind) {
    case "settings":
      return box(<>
        <div className="flex flex-1 flex-col gap-1.5 border-2 border-ink/30 p-2"><Bar w="w-1/3" c="bg-ink" /><Bar h="h-3" c="border-2 border-ink/30" /><Bar h="h-3" c="border-2 border-ink/30" /><Btn /></div>
        <div className="flex flex-col gap-1.5 border-2 border-accent p-2"><Bar w="w-1/4" c="bg-accent" /><span className="block h-4 w-20 bg-ink" /></div>
      </>);
    case "login":
      return box(<div className="mx-auto flex w-1/2 flex-1 flex-col justify-center gap-1.5 border-2 border-ink/30 p-2"><Bar w="w-1/2" c="bg-ink" /><Bar h="h-3" c="border-2 border-ink/30" /><Bar h="h-3" c="border-2 border-ink/30" /><span className="flex items-center gap-1"><span className="size-2.5 border-2 border-ink" /><Bar w="w-1/3" /></span><Btn w="w-full" /></div>);
    case "pricing":
      return box(<div className="grid flex-1 grid-cols-3 gap-1.5">{[0, 1, 2].map((i) => (
        <div key={i} className={`flex flex-col gap-1.5 p-2 ${i === 1 ? "border-2 border-accent" : "border-2 border-ink/30"}`}>{i === 1 && <span className="block h-2 w-8 bg-accent" />}<Bar w="w-1/2" c="bg-ink" /><Bar h="h-4" w="w-2/3" c="bg-ink/40" /><Bar /><Bar w="w-3/4" /><span className={`mt-auto block h-4 w-full ${i === 1 ? "bg-accent" : "border-2 border-ink"}`} /></div>
      ))}</div>);
    case "table":
      return box(<>
        <Bar c="bg-ink" h="h-3" />
        {[0, 1, 2, 3].map((i) => (<span key={i} className="flex items-center gap-2 border-b-2 border-ink/15 pb-1"><Bar w="w-1/3" /><span className={`block h-2.5 w-8 ${i % 2 ? "bg-ink/40" : "bg-accent"}`} /><Bar w="w-1/5" /><span className="ml-auto font-mono text-[0.625rem] leading-none">&middot;&middot;&middot;</span></span>))}
        <span className="mt-auto flex justify-center gap-1">{[0, 1, 2].map((i) => <span key={i} className={`block size-3 ${i === 0 ? "bg-ink" : "border-2 border-ink/40"}`} />)}</span>
      </>);
    case "toggles":
      return box(<div className="flex flex-1 flex-col justify-center gap-2 border-2 border-ink/30 p-2">{[1, 0, 1, 0].map((on, i) => (
        <span key={i} className="flex items-center justify-between gap-2"><Bar w="w-1/2" /><span className={`flex h-3.5 w-7 items-center p-0.5 ${on ? "justify-end bg-accent" : "bg-ink/25"}`}><span className="block size-2.5 bg-white" /></span></span>
      ))}</div>);
    default:
      return box(<>
        <div className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map((i) => <div key={i} className="flex flex-col gap-1 border-2 border-ink/30 p-1.5"><Bar w="w-1/2" /><Bar h="h-3" w="w-2/3" c="bg-ink" /></div>)}</div>
        <svg viewBox="0 0 120 40" preserveAspectRatio="none" className="min-h-0 w-full flex-1 border-2 border-ink/30 text-accent"><polyline points="0,34 11,30 22,32 33,24 44,26 55,18 66,20 77,12 88,15 99,8 110,10 120,4" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
      </>);
  }
}

/** Small picture for each "What it's for" card. */
function UseVisual({ i }: { i: number }) {
  const box = "flex min-h-28 flex-col justify-center gap-2 border-2 border-ink bg-white p-3 font-mono text-[0.75rem]";
  if (i === 0)
    return (
      <div className={box} aria-hidden="true">
        <span className="border-2 border-ink px-2 py-1 font-sans text-[0.8125rem]">&ldquo;Login with remember me&rdquo;</span>
        <span className="self-center text-accent-text">&darr;</span>
        <span className="flex flex-wrap gap-1">{["Card", "Input", "Checkbox", "Button"].map((c) => <span key={c} className="bg-ink px-1.5 text-paper">&lt;{c}&gt;</span>)}</span>
      </div>
    );
  if (i === 1)
    return (
      <div className={box} aria-hidden="true">
        <span className="flex justify-between"><span className="line-through">bg-[#ff3b30]</span><span className="bg-accent px-1.5 text-on-accent">lint</span></span>
        <span className="flex justify-between"><span className="line-through">&lt;div onClick&gt;</span><span className="bg-accent px-1.5 text-on-accent">lint</span></span>
        <span className="flex justify-between"><span>bg-destructive</span><span className="border-2 border-ink px-1">ok</span></span>
        <span className="flex justify-between"><span>&lt;Button&gt;</span><span className="border-2 border-ink px-1">ok</span></span>
      </div>
    );
  if (i === 2)
    return (
      <div className={box} aria-hidden="true">
        {["Built-in rules", "IBM Carbon", "GOV.UK", "GitHub Primer"].map((n, k) => (
          <span key={n} className="flex items-center gap-2"><span className={`block size-3 ${k === 0 ? "bg-ink" : "bg-accent"}`} />{n}</span>
        ))}
      </div>
    );
  return (
    <div className={`${box} flex-row flex-wrap content-center`} aria-hidden="true">
      {["Claude", "OpenAI", "OpenRouter", "Groq", "Ollama", "LM Studio"].map((m, k) => (
        <span key={m} className={k === 0 ? "bg-accent px-1.5 py-0.5 text-on-accent" : "border-2 border-ink px-1.5"}>{m}</span>
      ))}
    </div>
  );
}

const FIGURES = [
  { term: "shadcn/ui components", value: "61" },
  { term: "Mantine components", value: "125" },
  { term: "Library examples that render", value: "410/410" },
  { term: "Repairs per request", value: "≤ 3" },
];

export default function Landing() {
  return (
    <div className="poster" data-accent="violet">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b-2 border-ink bg-paper px-page py-4">
        <Link href="/" className="inline-flex items-center gap-3 text-xl font-black tracking-tight no-underline">
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny SVG, nothing to optimize */}
          <img src="/mark.svg" alt="" width={32} height={32} />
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
        <section className="border-b-2 border-ink">
         <div className="mx-auto grid max-w-page grid-cols-1 lg:min-h-[min(calc(100svh-66px),56rem)] lg:grid-cols-12 min-[90rem]:border-x-2 min-[90rem]:border-ink">
          <div className="flex min-w-0 flex-col justify-between gap-12 px-6 py-12 lg:col-span-5 lg:px-8 lg:py-16">
            <div className="flex flex-col gap-8">
              <p className="label m-0">Design System Oracle</p>
              <h1 className="m-0 text-display leading-[0.92] lg:text-[clamp(3.5rem,5.4vw,7rem)] xl:text-[clamp(4.5rem,6vw,5.75rem)]">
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
         </div>
        </section>

        <section className="border-b-2 border-ink px-page py-16 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">What it&rsquo;s for</h2>
            <p className="m-0 max-w-[46ch] lg:col-span-5">
              Generated UI is only useful if your team can keep it. The oracle writes code your design system already owns.
            </p>
          </div>
          <ul className="m-0 grid list-none grid-cols-1 gap-[2px] border-2 border-ink bg-ink p-0 md:grid-cols-2 lg:grid-cols-4">
            {USES.map((u, i) => (
              <li key={u.title} className="flex min-w-0 flex-col gap-4 bg-paper p-6">
                <UseVisual i={i} />
                <h3 className="m-0 text-title">{u.title}</h3>
                <p className="m-0 text-[0.9375rem]">{u.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="examples" className="border-b-2 border-ink px-page py-16 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">Ask for a screen</h2>
            <p className="m-0 max-w-[46ch] lg:col-span-5">
              Six of the twenty requests the eval runs on, and the components each one should come back with in each library.
            </p>
          </div>
          <ul className="m-0 grid list-none gap-[2px] border-2 border-ink bg-ink p-0 md:grid-cols-2 lg:grid-cols-3">
            {EXAMPLES.map((e, i) => (
              <li key={e.prompt} className="flex flex-col gap-6 bg-paper p-6">
                <Wire kind={e.wire} />
                <p className="m-0 text-title"><span className="mr-2 font-mono text-[0.875rem] text-accent-text">{String(i + 1).padStart(2, "0")}</span>&ldquo;{e.prompt}&rdquo;</p>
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

        <section className="field border-b-2 border-ink px-page py-16 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">What comes back</h2>
            <p className="m-0 max-w-[46ch] text-on-accent-dim lg:col-span-5">
              One file of TSX on the left, the screen it renders on the right. Every element is a library component, every color a token.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-[2px] border-2 border-ink bg-ink lg:grid-cols-2">
            <pre className="m-0 min-w-0 overflow-x-auto bg-ink p-6 font-mono text-[0.8125rem] leading-relaxed text-paper">{SAMPLE_TSX}</pre>
            <div className="flex min-w-0 flex-col gap-4 bg-[#fafafa] p-6 font-sans text-[#18181b]" role="img" aria-label="The rendered settings page: a Profile card with name and email fields and a Save button, and a Danger zone card with a red Delete account button">
              <ShowCard title="Profile" sub="This is how others see you.">
                <ShowField label="Name" value="Ada Lovelace" />
                <ShowField label="Email" value="ada@example.com" />
                <span className="self-start rounded-md bg-[#18181b] px-4 py-2 text-sm font-medium text-white">Save changes</span>
              </ShowCard>
              <ShowCard title="Danger zone" sub="Deleting your account removes all of your data. This can't be undone." danger>
                <span className="self-start rounded-md bg-[#dc2626] px-4 py-2 text-sm font-medium text-white">Delete account</span>
              </ShowCard>
              <p className="m-0 mt-auto font-mono text-[0.75rem] text-[#71717a]">shadcn/ui · light · 3 → 1 → 0 problems</p>
            </div>
          </div>
          <p className="mt-6 mb-0 text-[0.9375rem] text-on-accent-dim">
            Illustrated: the code is shortened and the preview is redrawn in shadcn/ui&rsquo;s default look.
          </p>
        </section>

        <section className="border-b-2 border-ink px-page py-16 lg:py-24">
          <h2 className="m-0 mb-12 text-headline">See it run</h2>
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="max-w-[960px] border-2 border-ink lg:col-span-8">
              {/* eslint-disable-next-line @next/next/no-img-element -- animated GIF, no resizing wanted */}
              <img src="/demo.gif" width={960} height={573} alt="The studio: a request becomes a plan, code, problem counts per attempt and a live preview" className="block h-auto w-full" loading="lazy" />
            </div>
            <div className="flex flex-col gap-6 lg:col-span-4">
              <ol className="steps m-0 grid-cols-1">
                {RUN.map((r) => (
                  <li key={r} className="pb-4 text-base">{r}</li>
                ))}
              </ol>
              <p className="m-0 text-[0.9375rem]">
                Recorded against a fake model server, so the screen is a fixed example. The flow and the checks are real. Saved runs are in the <Link href="/gallery" className="font-bold">gallery</Link>.
              </p>
            </div>
          </div>
        </section>

        <section id="how" className="field bg-lattice border-b-2 border-ink px-page py-16 lg:py-24">
          <div className="mb-12 grid items-end gap-4 lg:grid-cols-12 lg:gap-8">
            <h2 className="m-0 text-headline lg:col-span-7">How it works</h2>
            <p className="m-0 max-w-[46ch] text-on-accent-dim lg:col-span-5">
              Five stages for one request. The last two loop: problems go back to the model until the count hits zero, at most three times.
            </p>
          </div>
          <ol className="m-0 grid list-none grid-cols-1 gap-[2px] border-2 border-ink bg-ink p-0 md:grid-cols-2 lg:grid-cols-5">
            <Stage n="01" title="Retrieve" body={STEPS[0].body}>
              <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-hidden="true">
                {RETRIEVED.map(([c, score]) => (
                  <li key={c} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 font-mono text-[0.8125rem]">
                    <span className="truncate">{c}</span>
                    <span className="h-3 bg-accent" style={{ width: `${score}%` }} />
                  </li>
                ))}
              </ul>
            </Stage>
            <Stage n="02" title="Plan" body={STEPS[1].body}>
              <div className="flex flex-col gap-3 border-l-4 border-accent pl-3" aria-hidden="true">
                {TURN.plan.map((part) => (
                  <div key={part.part} className="flex flex-col gap-1">
                    <span className="text-[0.875rem] font-bold">{part.part}</span>
                    <span className="flex flex-wrap gap-1">
                      {part.components.map((c) => (
                        <span key={c} className="border-2 border-ink px-1.5 font-mono text-[0.75rem]">{c}</span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </Stage>
            <Stage n="03" title="Generate" body={STEPS[2].body}>
              <pre className="m-0 overflow-hidden bg-ink p-3 font-mono text-[0.75rem] leading-relaxed text-paper" aria-hidden="true">{`<Card>
  <CardHeader>
    <CardTitle>Profile</CardTitle>
  </CardHeader>
  <Input id="name" />
  <Button>Save</Button>
</Card>`}</pre>
            </Stage>
            <Stage n="04" title="Check" body={STEPS[3].body}>
              <ul className="m-0 flex list-none flex-col gap-[2px] border-2 border-ink bg-ink p-0" aria-hidden="true">
                {CHECKS.map(([c, n]) => (
                  <li key={c} className="flex items-center justify-between bg-white px-3 py-1.5 font-mono text-[0.8125rem]">
                    {c}
                    <span className={n ? "bg-accent px-1.5 text-on-accent" : "px-1.5"}>{n}</span>
                  </li>
                ))}
              </ul>
            </Stage>
            <Stage n="05" title="Repair" body={STEPS[4].body}>
              <div className="flex h-28 items-end gap-3 border-b-2 border-ink" aria-hidden="true">
                {TURN.attempts.map((a) => (
                  <div key={a.name} className="flex flex-1 flex-col items-center gap-1">
                    <span className="font-mono text-[0.8125rem] font-bold">{a.problems}</span>
                    <span className={a.problems ? "w-full bg-accent" : "w-full border-2 border-ink"} style={{ height: `${Math.max(a.problems * 24, 6)}px` }} />
                  </div>
                ))}
              </div>
              <div className="flex gap-3 font-mono text-[0.6875rem]" aria-hidden="true">
                {TURN.attempts.map((a) => <span key={a.name} className="flex-1 text-center">{a.name}</span>)}
              </div>
            </Stage>
          </ol>
          <dl className="m-0 mt-12 grid grid-cols-2 border-t-2 border-on-accent lg:grid-cols-4">
            {FIGURES.map((f) => (
              <div key={f.term} className="pt-4 pr-4 pb-2">
                <dt className="label text-on-accent-dim">{f.term}</dt>
                <dd className="m-0 mt-1 font-mono text-figure">{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="bg-ink px-page py-16 text-paper lg:py-24">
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

      <footer className="field flex flex-wrap justify-between gap-x-6 gap-y-2 px-page py-6 font-bold">
        <span>ds-oracle</span>
        <span>
          <Link href="/studio" className="no-underline hover:underline">Studio</Link> · <Link href="/gallery" className="no-underline hover:underline">Gallery</Link> · <Link href="/search" className="no-underline hover:underline">Search</Link>
        </span>
      </footer>
    </div>
  );
}
