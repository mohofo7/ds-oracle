import { ConfigError } from "@/lib/config";
import { getChatProviders } from "@/lib/providers";
import { liveAccess } from "@/lib/server/access";

/** The chat providers configured on the server (ids only, never keys or URLs) and whether live generation needs a code. */
export async function GET() {
  const access = liveAccess();
  if (access === "off") return Response.json({ providers: [], access });
  try {
    return Response.json({ providers: getChatProviders().map((p) => p.id), access });
  } catch (e) {
    if (e instanceof ConfigError) return Response.json({ providers: [], access, error: e.message }, { status: 500 });
    throw e;
  }
}
