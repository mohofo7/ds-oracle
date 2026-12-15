import { z } from "zod";
import { ConfigError } from "@/lib/config";
import { generate } from "@/lib/generate/pipeline";
import { getChatProvider } from "@/lib/providers";
import { IndexMismatchError } from "@/lib/retrieve";
import { getLibrary, searchHints } from "@/lib/server/library";

const Body = z.object({ prompt: z.string().trim().min(3).max(2000) });

/**
 * POST { prompt } streams NDJSON events: plan, context, code (deltas), done; or error.
 * Keys stay on the server; errors are sent as messages only.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send JSON { prompt: string (3-2000 chars) }." }, { status: 400 });

  let deps;
  try {
    deps = { chat: getChatProvider(), ...getLibrary(), search: searchHints };
  } catch (e) {
    if (e instanceof ConfigError || e instanceof IndexMismatchError) return Response.json({ error: e.message }, { status: 500 });
    throw e;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (v: unknown) => controller.enqueue(encoder.encode(JSON.stringify(v) + "\n"));
      try {
        for await (const ev of generate(parsed.data.prompt, deps)) {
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
