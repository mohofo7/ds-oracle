import { timingSafeEqual } from "node:crypto";

/**
 * Who may call the model. "open": anyone (local dev). "code": only with ACCESS_CODE in the
 * x-access-code header. "off": nobody, which is the default on Vercel without ACCESS_CODE, so a deploy
 * never spends the key on the public by accident.
 */
export type LiveAccess = "open" | "code" | "off";

type Env = Record<string, string | undefined>;

export function liveAccess(env: Env = process.env): LiveAccess {
  if (env.ACCESS_CODE?.trim()) return "code";
  return env.VERCEL ? "off" : "open";
}

/** Null when the request may generate, else the refusal to send (401 or 403). */
export function checkAccess(req: Request, env: Env = process.env): Response | null {
  const mode = liveAccess(env);
  if (mode === "open") return null;
  if (mode === "off") return Response.json({ error: "Live generation is off on this deployment. See the gallery." }, { status: 403 });
  const given = Buffer.from(req.headers.get("x-access-code") ?? "");
  const want = Buffer.from(env.ACCESS_CODE!.trim());
  if (given.length === want.length && timingSafeEqual(given, want)) return null;
  return Response.json({ error: "Wrong or missing access code." }, { status: 401 });
}
