import { expect, test } from "vitest";
import { clientKey, createLimiter } from "./rate-limit";

test("limits per client per window, then resets", () => {
  const l = createLimiter({ perWindow: 2, windowMs: 1000, perDay: 100 });
  expect(l.take("a", 0)).toBe(0);
  expect(l.take("a", 10)).toBe(0);
  expect(l.take("a", 20)).toBe(1);
  expect(l.take("b", 20)).toBe(0);
  expect(l.take("a", 1000)).toBe(0);
});

test("daily cap applies across clients", () => {
  const l = createLimiter({ perWindow: 10, windowMs: 1000, perDay: 2 });
  l.take("a", 0);
  l.take("b", 0);
  expect(l.take("c", 0)).toBe(86_400);
  expect(l.take("c", 86_400_000)).toBe(0);
});

test("client key is the first forwarded hop", () => {
  expect(clientKey(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }))).toBe("1.2.3.4");
  expect(clientKey(new Request("http://x"))).toBe("anonymous");
});
