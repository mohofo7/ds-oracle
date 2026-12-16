import { ConfigError } from "@/lib/config";
import { getChatProviders } from "@/lib/providers";

/** The chat providers configured on the server: ids only, never keys or URLs. */
export async function GET() {
  try {
    return Response.json({ providers: getChatProviders().map((p) => p.id) });
  } catch (e) {
    if (e instanceof ConfigError) return Response.json({ providers: [], error: e.message }, { status: 500 });
    throw e;
  }
}
