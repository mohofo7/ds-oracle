/**
 * Fixed-window rate limit per client and a global daily cap, kept in memory.
 * shortcut: per server instance, so N instances allow N times the limit; for a strict global limit add a
 * Vercel Firewall rate-limit rule on /api/generate or a shared store (Upstash Redis).
 */
export interface Limiter {
  /** Seconds to wait when the call is refused, or 0 when it may go ahead. */
  take(key: string, now?: number): number;
}

export function createLimiter(opts: { perWindow: number; windowMs: number; perDay: number }): Limiter {
  const hits = new Map<string, { start: number; count: number }>();
  let day = { start: 0, count: 0 };
  const DAY = 86_400_000;
  return {
    take(key, now = Date.now()) {
      if (now - day.start >= DAY) day = { start: now, count: 0 };
      if (day.count >= opts.perDay) return Math.ceil((day.start + DAY - now) / 1000);
      let h = hits.get(key);
      if (!h || now - h.start >= opts.windowMs) {
        if (hits.size > 10_000) hits.clear(); // Bound memory under many distinct clients.
        h = { start: now, count: 0 };
        hits.set(key, h);
      }
      if (h.count >= opts.perWindow) return Math.ceil((h.start + opts.windowMs - now) / 1000);
      h.count++;
      day.count++;
      return 0;
    },
  };
}

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

let shared: Limiter | undefined;
/** The /api/generate limiter. Each model call counts, so a turn with repairs uses several. */
export const generateLimiter = () =>
  (shared ??= createLimiter({
    perWindow: num(process.env.RATE_LIMIT_PER_10_MIN, 40),
    windowMs: 600_000,
    perDay: num(process.env.RATE_LIMIT_PER_DAY, 1000),
  }));

/** Client key: the first x-forwarded-for hop (set by Vercel and most proxies), else one shared bucket. */
export const clientKey = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "anonymous";
