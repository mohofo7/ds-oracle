import { chunkPage } from "./chunk";
import type { CorpusId, GuidelineChunk } from "./types";

export interface PageFile { path: string; markdown: string }  // path relative to vendor/guidelines/<source>
interface Page { page: string; slug: string; url: string; markdown: string }

const BASE: Record<CorpusId, string> = {
  carbon: "https://carbondesignsystem.com",
  govuk: "https://design-system.service.gov.uk",
  primer: "https://primer.style/product",
};
// Pages that are listings, deprecated APIs or framework-specific code docs, not guidance.
const SKIP_BASENAME = /^(index|deprecated|rails|react)$/;
const titleCase = (s: string) => s.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");

function pageTitle(markdown: string, slug: string): string {
  const fm = markdown.match(/^---\n([\s\S]*?)\n---/)?.[1].match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1];
  return fm ?? markdown.replace(/^---\n[\s\S]*?\n---/, "").match(/^# (.+)$/m)?.[1].trim() ?? titleCase(slug);
}

/** Map vendored files to pages: one page per file, with its public URL. */
export function pagesFor(source: CorpusId, files: PageFile[]): Page[] {
  const out: Page[] = [];
  for (const { path, markdown } of files) {
    const parts = path.replace(/\.mdx?$/, "").split("/");
    const last = parts[parts.length - 1];
    let slug: string;
    let urlPath: string;
    if (source === "carbon") {
      if (parts[0] === "components") {
        if (last !== "usage") continue;
        slug = parts[1];
        urlPath = `components/${slug}/usage`;
      } else {
        const dirPage = last === "index";
        slug = dirPage ? parts[parts.length - 2] : last;
        urlPath = parts.slice(0, dirPage ? -1 : undefined).join("/");
      }
    } else {
      if (SKIP_BASENAME.test(last) && !(source === "govuk" && last === "index")) continue;
      const trimmed = last === "index" ? parts.slice(0, -1) : parts;
      slug = trimmed[trimmed.length - 1];
      urlPath = trimmed.join("/");
    }
    out.push({ page: pageTitle(markdown, slug), slug, url: `${BASE[source]}/${urlPath}/`, markdown });
  }
  return out;
}

/** One chunk per `## <id>: <title>` heading; id is `builtin/<id>`. */
export function parseBuiltin(markdown: string): GuidelineChunk[] {
  const chunks: GuidelineChunk[] = [];
  for (const part of markdown.split(/^(?=## )/m)) {
    const m = part.match(/^## ([a-z0-9-]+):\s*([^\n]+)\n([\s\S]*)$/);
    if (m) chunks.push({ id: `builtin/${m[1]}`, source: "builtin", page: "Built-in rules", heading: m[2].trim(), text: m[3].trim(), url: "" });
  }
  return chunks;
}

/** H2/H3 chunks of the repo's own guideline files (README.md skipped). */
export function customChunks(files: PageFile[]): GuidelineChunk[] {
  return files
    .filter((f) => !/(^|\/)README\.md$/i.test(f.path))
    .flatMap((f) => {
      const slug = f.path.replace(/\.md$/, "");
      return chunkPage({ source: "custom", page: pageTitle(f.markdown, slug), slug, url: "", markdown: f.markdown });
    });
}
