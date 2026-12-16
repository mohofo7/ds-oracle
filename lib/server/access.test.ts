import { expect, it } from "vitest";
import { checkAccess, liveAccess } from "./access";

const req = (code?: string) => new Request("http://x", { headers: code ? { "x-access-code": code } : {} });

it("is open locally, off on Vercel without a code, and code-gated when ACCESS_CODE is set", () => {
  expect(liveAccess({})).toBe("open");
  expect(liveAccess({ VERCEL: "1" })).toBe("off");
  expect(liveAccess({ VERCEL: "1", ACCESS_CODE: "s3cret" })).toBe("code");
  expect(liveAccess({ ACCESS_CODE: "  " })).toBe("open");
});

it("checks the code", () => {
  expect(checkAccess(req(), {})).toBeNull();
  expect(checkAccess(req("x"), { VERCEL: "1" })?.status).toBe(403);
  const env = { ACCESS_CODE: "s3cret" };
  expect(checkAccess(req("s3cret"), env)).toBeNull();
  expect(checkAccess(req("s3cre"), env)?.status).toBe(401);
  expect(checkAccess(req(), env)?.status).toBe(401);
});
