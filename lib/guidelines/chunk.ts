import type { GuidelineChunk, GuidelineSource } from "./types";

const MAX_WORDS = 180;
const SHORT_WORDS = 40;
const MIN_INTRO_WORDS = 20;
const SKIP_HEADING = /^(code|nunjucks|html|react|rails|figma|how to use the nunjucks macro|implementation|props|api)/i;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const kebab = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Docs page source (md, MDX, Nunjucks-flavoured md) to plain markdown: headings, lists and paragraphs only. */
export function cleanMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n?/, "")
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{%[\s\S]*?%\}/g, "")
    .replace(/\{\{[\s\S]*?\}\}/g, "")
    .replace(/^import\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?/gm, "")
    .replace(/^(?:import|export)\s[^\n]*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<\/?[A-Za-z][^>]*>/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pack paragraphs into pieces of at most MAX_WORDS. shortcut: a single paragraph over the cap is cut at a word boundary, split at sentences if that ever reads badly. */
function pack(body: string): string[] {
  const out: string[] = [];
  let cur = "";
  const flush = () => { if (cur) out.push(cur); cur = ""; };
  for (const para of body.split(/\n{2,}/).filter((p) => p.trim())) {
    if (wordCount(para) > MAX_WORDS) {
      flush();
      const ws = para.split(/\s+/);
      for (let i = 0; i < ws.length; i += MAX_WORDS) out.push(ws.slice(i, i + MAX_WORDS).join(" "));
    } else if (cur && wordCount(cur) + wordCount(para) > MAX_WORDS) {
      flush();
      cur = para;
    } else {
      cur = cur ? `${cur}\n\n${para}` : para;
    }
  }
  flush();
  return out;
}

/** Split a page at H2/H3 into 80 to 180 word chunks; code-only and implementation sections are dropped. */
export function chunkPage(opts: { source: GuidelineSource; page: string; slug: string; url: string; markdown: string }): GuidelineChunk[] {
  const { source, page, slug, url } = opts;
  const parts = cleanMarkdown(opts.markdown).replace(/^# [^\n]*\n?/gm, "").split(/^(?=#{2,3} )/m);
  const chunks: GuidelineChunk[] = [];
  const seen = new Map<string, number>();
  const add = (heading: string, text: string) => {
    const base = `${source}/${slug}#${kebab(heading)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    chunks.push({ id: n === 1 ? base : `${base}-${n}`, source, page, heading, text, url });
  };

  for (const part of parts) {
    const m = part.match(/^#{2,3} ([^\n]*)\n?([\s\S]*)$/);
    const heading = m ? m[1].trim() : page;
    const body = (m ? m[2] : part).trim();
    if (!body || (m && SKIP_HEADING.test(heading))) continue;
    const n = wordCount(body);
    if (!m && n < MIN_INTRO_WORDS) continue;
    const prev = chunks[chunks.length - 1];
    if (m && n < SHORT_WORDS && prev && wordCount(prev.text) + n + wordCount(heading) <= MAX_WORDS) {
      prev.text += `\n\n${heading}\n${body}`;
      continue;
    }
    for (const piece of pack(body)) add(heading, piece);
  }
  return chunks;
}
