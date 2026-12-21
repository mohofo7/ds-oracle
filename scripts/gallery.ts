/**
 * pnpm gallery: run the full pipeline (plan, generate, validate, repair) with your configured chat provider
 * and save each run to data/gallery.json for the public /gallery page, which then needs no model calls.
 *   pnpm gallery                                   the default set of eval queries for both libraries
 *   pnpm gallery --library mantine --ids login,faq    eval queries by id
 *   pnpm gallery --library shadcn --prompt "A kanban board with three columns"
 *   pnpm gallery --guidelines off|builtin,carbon,...   guideline setting (default builtin)
 *   pnpm gallery --brand eval/brand-kits/harbor.json   generate with a brand kit loaded (ids get a -<brand> suffix)
 * Entries with the same id are replaced. Needs pnpm preview:build (for the render check). Commit the file to publish.
 */
import fs from "node:fs";
import path from "node:path";
import type { Gallery, GalleryEntry } from "../lib/gallery";
import { parseKit } from "../lib/brand/kit";
import { isLibraryId, LIBRARY_IDS, type LibraryId } from "../lib/libraries";
import { generateWithRepairs, setup } from "../eval/run";
import { parseGuidelinesArg, type Query } from "../eval/metrics";

const FILE = path.resolve(process.env.GALLERY_PATH ?? "data/gallery.json");
const DEFAULTS: Record<LibraryId, string[]> = {
  shadcn: ["settings-danger-zone", "login", "pricing", "users-table", "notification-prefs", "faq"],
  mantine: ["login", "pricing", "notification-prefs"],
};
const flag = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

async function main() {
  const lib = flag("--library");
  if (lib !== undefined && !isLibraryId(lib)) throw new Error(`--library must be one of ${LIBRARY_IDS.join(", ")}`);
  const queries = JSON.parse(fs.readFileSync("eval/queries.json", "utf8")) as Query[];
  const custom = flag("--prompt");
  const brandFile = flag("--brand");
  const brand = brandFile ? parseKit(fs.readFileSync(brandFile, "utf8")) : undefined;
  const suffix = brand ? `-${slug(brand.name)}` : "";
  const ids = flag("--ids")?.split(",");
  const jobs: { library: LibraryId; id: string; prompt: string }[] = [];
  for (const library of lib ? [lib] : LIBRARY_IDS) {
    if (custom) jobs.push({ library, id: `${library}-${slug(custom)}${suffix}`, prompt: custom });
    else
      for (const id of ids ?? DEFAULTS[library]) {
        const q = queries.find((x) => x.id === id);
        if (!q) throw new Error(`No eval query "${id}". Ids: ${queries.map((x) => x.id).join(", ")}`);
        jobs.push({ library, id: `${library}-${id}${suffix}`, prompt: q.query });
      }
  }

  const g = parseGuidelinesArg(process.argv);
  const gallery: Gallery = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { entries: [] };
  for (const library of new Set(jobs.map((j) => j.library))) {
    const { deps, validate, review, close } = await setup(library, g, brand);
    try {
      for (const job of jobs.filter((j) => j.library === library)) {
        const t0 = performance.now();
        try {
          const { plan, attempts, usage, guidelines } = await generateWithRepairs(job.prompt, deps, validate, 3, [], review);
          const entry: GalleryEntry = { id: job.id, library, provider: deps.chat.id, date: new Date().toISOString(), prompt: job.prompt, plan, attempts, guidelines: { label: g.label, used: guidelines }, ...(brand && { brand }), tokens: usage, ms: Math.round(performance.now() - t0) };
          gallery.entries = [...gallery.entries.filter((e) => e.id !== job.id), entry];
          fs.writeFileSync(FILE, JSON.stringify(gallery, null, 2) + "\n");
          console.log(`saved  ${job.id.padEnd(36)} problems ${attempts.map((a) => a.problems.length).join(" → ")}`);
        } catch (e) {
          console.log(`failed ${job.id.padEnd(36)} ${(e as Error).message.slice(0, 200)}`);
        }
      }
    } finally {
      await close();
    }
  }
  console.log(`\n${gallery.entries.length} entries in ${path.relative(process.cwd(), FILE)}. Commit it to publish them on /gallery.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
