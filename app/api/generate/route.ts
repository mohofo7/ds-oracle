import { z } from "zod";
import { BrandSummarySchema } from "@/lib/brand/kit";
import { ConfigError } from "@/lib/config";
import { GuidelineSettingsSchema, PlanSchema } from "@/lib/generate/prompts";
import { generate, revise, type GenerateDeps } from "@/lib/generate/pipeline";
import { getChatProvider } from "@/lib/providers";
import { IndexMismatchError } from "@/lib/retrieve";
import type { Problem } from "@/lib/validate/problems";
import { reviewCode } from "@/lib/generate/review";
import { IMAGE_ONLY_REQUEST, ImageSchema, imageErrorMessage } from "@/lib/generate/image";
import { MAX_SOURCE_CHARS, SOURCE_ONLY_REQUEST } from "@/lib/generate/source";
import { VARIATIONS } from "@/lib/generate/variations";
import { hasAnyGuidelines, selectGuidelines } from "@/lib/server/guidelines";
import { DEFAULT_GUIDELINES } from "@/lib/guidelines/retrieve";
import { getLibrary, searchHintsFor } from "@/lib/server/library";
import { LIBRARY_IDS } from "@/lib/libraries";
import { systemLibrary, SystemSummarySchema } from "@/lib/system/system";
import { checkAccess } from "@/lib/server/access";
import { clientKey, generateLimiter } from "@/lib/server/rate-limit";

const Body = z.object({
  /** May be empty when an image or an existing screen is sent. */
  prompt: z.string().trim().max(2000).default(""),
  /** A provider id from GET /api/providers; the default when absent. */
  provider: z.string().max(200).optional(),
  library: z.enum(LIBRARY_IDS).default("shadcn"),
  /** The user's own component library, instead of `library`: names, descriptions, props and color names. Never its source. */
  system: SystemSummarySchema.optional(),
  /** Revise an earlier result: fix validation problems or apply a follow-up instruction. */
  revise: z
    .object({
      plan: PlanSchema,
      code: z.string().max(60_000),
      feedback: z.string().trim().min(1).max(8000),
    })
    .optional(),
  /** Review code against the active guidelines instead of generating; streams one `review` event. */
  review: z.object({ plan: PlanSchema, code: z.string().max(60_000), instructions: z.array(z.string().max(2000)).max(20).optional() }).optional(),
  /** Which guideline sources to apply; pasted text is `custom` (never logged). */
  guidelines: GuidelineSettingsSchema.optional(),
  /** A screenshot or mockup to rebuild, sent with the first request and every revision. Never stored or logged. */
  image: ImageSchema.optional(),
  /** The code of an existing screen to rebuild with the library, sent with the first request only. Never stored or logged. */
  source: z.string().trim().min(1).max(MAX_SOURCE_CHARS).optional(),
  /** Also write loading, empty and error states, shown through a `state` prop. */
  states: z.boolean().optional(),
  /** Which layout direction to follow (index into VARIATIONS), when comparing drafts of one request. First requests only. */
  variation: z.number().int().min(0).max(VARIATIONS.length - 1).optional(),
  /** The org's brand kit summary: name, whether there is a logo, image names and labels. Never the assets. */
  brand: BrandSummarySchema.optional(),
}).refine((b) => b.image || b.source || b.prompt.length >= 3);

/**
 * POST { prompt, provider?, library?, revise? } streams NDJSON events: plan, context, code (deltas), done; or error.
 * With `revise`, only code and done. Keys stay on the server; errors are sent as messages only.
 */
/** A turn streams for up to a minute or two with slower models. */
export const maxDuration = 300;

export async function POST(request: Request) {
  // JSON only: another content type would let code in the preview frame post here without a CORS preflight and spend the key.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send content-type: application/json." }, { status: 415 });
  const wait = generateLimiter().take(clientKey(request));
  if (wait) return Response.json({ error: `Rate limit reached. Try again in ${wait} s.` }, { status: 429, headers: { "retry-after": String(wait) } });
  // After the rate limit, so guessing codes is rate-limited too.
  const refused = checkAccess(request);
  if (refused) return refused;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send JSON { prompt: string (3-2000 chars, may be empty with image or source), source?: string (max 30000 chars), states?: boolean, variation?: 0 | 1 | 2, image?: { mediaType: \"image/png\" | \"image/jpeg\" | \"image/webp\" | \"image/gif\", data: base64 }, provider?, library?: \"shadcn\" | \"mantine\", system?: { name, components, colors }, revise?: { plan, code, feedback }, review?: { plan, code, instructions?: string[] }, guidelines?: { builtin?: boolean, sources?: (\"carbon\" | \"govuk\" | \"primer\")[], custom?: string (max 4000 chars) }, brand?: { name: string (max 60), hasLogo: boolean, images: { name: string, label: string (max 120) }[] (max 8) } }." }, { status: 400 });
  const { provider, library, system, revise: rev, review: rv, guidelines: settings, image, source, states, variation, brand } = parsed.data;
  const prompt = parsed.data.prompt || (source ? SOURCE_ONLY_REQUEST : IMAGE_ONLY_REQUEST);
  if (rev && rv) return Response.json({ error: "Send either revise or review, not both." }, { status: 400 });

  let deps: GenerateDeps;
  try {
    const lib = system ? systemLibrary(system, getLibrary("shadcn").tokens) : getLibrary(library);
    deps = {
      chat: getChatProvider(provider), ...lib, search: system ? undefined : searchHintsFor(library), brand, states,
      guidelines: (r, p) => selectGuidelines(r, p, lib.catalog, settings ?? DEFAULT_GUIDELINES),
    };
  } catch (e) {
    if (e instanceof ConfigError || e instanceof IndexMismatchError) return Response.json({ error: e.message }, { status: 500 });
    throw e;
  }

  async function* reviewEvents(): AsyncGenerator<unknown> {
    let r = { problems: [] as Problem[], usage: { inputTokens: 0, outputTokens: 0 } };
    try {
      const active = await deps.guidelines!(prompt, rv!.plan);
      if (hasAnyGuidelines(active)) r = await reviewCode(rv!.code, prompt, active, deps.chat, rv!.instructions);
    } catch (e) {
      console.error("[review]", e instanceof Error ? e.message : e); // a failed review never fails the turn
    }
    yield { type: "review", problems: r.problems, usage: r.usage };
  }
  const events = rv ? reviewEvents() : rev ? revise(prompt, rev.plan, rev.code, rev.feedback, deps, image) : generate(prompt, deps, image, source, variation);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (v: unknown) => controller.enqueue(encoder.encode(JSON.stringify(v) + "\n"));
      try {
        for await (const ev of events) {
          if (request.signal.aborted) break;
          send(ev);
        }
      } catch (e) {
        console.error("[generate]", e instanceof Error ? e.message : e);
        const message = e instanceof Error ? e.message : "Generation failed";
        send({ type: "error", message: image && !rv ? imageErrorMessage(deps.chat.id, message) : message });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
