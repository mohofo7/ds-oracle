import type { GuidelineChunk, GuidelineSource } from "./types";

const MAX_WORDS = 180;
const SHORT_WORDS = 40;
const MIN_INTRO_WORDS = 20;
const SKIP_HEADING = /^(code|nunjucks|html|react|rails|figma|how to use the nunjucks macro|implementation|props|api|live demo|related|references|feedback|how to test)/i;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;
const kebab = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Docs page source (md, MDX, Nunjucks-flavoured md) to plain markdown: headings, lists and paragraphs only. */
export function cleanMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n?/, "")
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<AnchorLinks>[\s\S]*?<\/AnchorLinks>/g, "")
    .replace(/\{%[\s\S]*?%\}/g, "")
    .replace(/\{\{[\s\S]*?\}\}/g, "")
    .replace(/^import\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?/gm, "")
    .replace(/^(?:import|export)\s[^\n]*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\{' '\}/g, " ")
    .replace(/\{`([^`]*)`\}/g, "$1")
    .replace(/\[([^\]]+)\]\(<?\[?[^)\s]*\)?>?\)/g, "$1")
    .replace(/^(\|.*)$/gm, (row) => row.replace(/ {2,}/g, " ").replace(/-{4,}/g, "---"))
    .replace(/<\/?[A-Za-z][^>]*>/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Cut one oversized paragraph into near-equal pieces at sentence boundaries (a single sentence over the cap is cut at a word boundary). */
function splitLong(para: string): string[] {
  const target = Math.ceil(wordCount(para) / Math.ceil(wordCount(para) / MAX_WORDS));
  const out: string[] = [];
  let cur: string[] = [];
  for (const sentence of para.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)\s*/g) ?? [para]) {
    for (let ws = sentence.split(/\s+/).filter(Boolean); ws.length; ) {
      const room = target - cur.length;
      if (room <= 0 || (cur.length && ws.length > room && cur.length + ws.length > MAX_WORDS)) { out.push(cur.join(" ")); cur = []; continue; }
      const take = ws.length <= MAX_WORDS ? ws.length : room;
      cur.push(...ws.slice(0, take));
      ws = ws.slice(take);
    }
    if (cur.length >= target) { out.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
}

/** Pack paragraphs into pieces of at most MAX_WORDS; a tiny last piece joins the one before it when that fits. */
function pack(body: string): string[] {
  const out: string[] = [];
  let cur = "";
  const flush = () => { if (cur) out.push(cur); cur = ""; };
  for (const para of body.split(/\n{2,}/).filter((p) => p.trim())) {
    if (wordCount(para) > MAX_WORDS) {
      flush();
      out.push(...splitLong(para));
    } else if (cur && wordCount(cur) + wordCount(para) > MAX_WORDS) {
      flush();
      cur = para;
    } else {
      cur = cur ? `${cur}\n\n${para}` : para;
    }
  }
  flush();
  const last = out[out.length - 1];
  if (out.length > 1 && wordCount(last) < SHORT_WORDS && wordCount(out[out.length - 2]) + wordCount(last) <= MAX_WORDS) {
    out.pop();
    out[out.length - 1] += `\n\n${last}`;
  }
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

  let skipH2 = false;
  for (const part of parts) {
    const m = part.match(/^(#{2,3}) ([^\n]*)\n?([\s\S]*)$/);
    const heading = m ? m[2].trim() : page;
    const body = (m ? m[3] : part).trim();
    if (m?.[1] === "##") skipH2 = SKIP_HEADING.test(heading);
    if (!body || (m && (skipH2 || SKIP_HEADING.test(heading)))) continue;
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
