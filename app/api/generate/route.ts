import { z } from "zod";
import { ConfigError } from "@/lib/config";
import { GuidelineSettingsSchema, PlanSchema } from "@/lib/generate/prompts";
import { generate, revise, type GenerateDeps } from "@/lib/generate/pipeline";
import { getChatProvider } from "@/lib/providers";
import { IndexMismatchError } from "@/lib/retrieve";
import { selectGuidelines } from "@/lib/server/guidelines";
import { DEFAULT_GUIDELINES } from "@/lib/guidelines/retrieve";
import { getLibrary, searchHintsFor } from "@/lib/server/library";
import { LIBRARY_IDS } from "@/lib/libraries";
import { checkAccess } from "@/lib/server/access";
import { clientKey, generateLimiter } from "@/lib/server/rate-limit";

const Body = z.object({
  prompt: z.string().trim().min(3).max(2000),
  /** A provider id from GET /api/providers; the default when absent. */
  provider: z.string().max(200).optional(),
  library: z.enum(LIBRARY_IDS).default("shadcn"),
  /** Revise an earlier result: fix validation problems or apply a follow-up instruction. */
  revise: z
    .object({
      plan: PlanSchema,
      code: z.string().max(60_000),
      feedback: z.string().trim().min(1).max(8000),
    })
    .optional(),
  /** Which guideline sources to apply; pasted text is `custom` (never logged). */
  guidelines: GuidelineSettingsSchema.optional(),
});

/**
 * POST { prompt, provider?, library?, revise? } streams NDJSON events: plan, context, code (deltas), done; or error.
 * With `revise`, only code and done. Keys stay on the server; errors are sent as messages only.
 */
/** A turn streams for up to a minute or two with slower models. */
export const maxDuration = 300;

export async function POST(request: Request) {
  const wait = generateLimiter().take(clientKey(request));
  if (wait) return Response.json({ error: `Rate limit reached. Try again in ${wait} s.` }, { status: 429, headers: { "retry-after": String(wait) } });
  // After the rate limit, so guessing codes is rate-limited too.
  const refused = checkAccess(request);
  if (refused) return refused;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send JSON { prompt: string (3-2000 chars), provider?, library?: \"shadcn\" | \"mantine\", revise?: { plan, code, feedback }, guidelines?: { builtin?: boolean, sources?: (\"carbon\" | \"govuk\" | \"primer\")[], custom?: string (max 4000 chars) } }." }, { status: 400 });
  const { prompt, provider, library, revise: rev, guidelines: settings } = parsed.data;

  let deps: GenerateDeps;
  try {
    const lib = getLibrary(library);
    deps = {
      chat: getChatProvider(provider), ...lib, search: searchHintsFor(library),
      guidelines: (r, p) => selectGuidelines(r, p, lib.catalog, settings ?? DEFAULT_GUIDELINES),
    };
  } catch (e) {
    if (e instanceof ConfigError || e instanceof IndexMismatchError) return Response.json({ error: e.message }, { status: 500 });
    throw e;
  }

  const events = rev ? revise(prompt, rev.plan, rev.code, rev.feedback, deps) : generate(prompt, deps);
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
        send({ type: "error", message: e instanceof Error ? e.message : "Generation failed" });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
