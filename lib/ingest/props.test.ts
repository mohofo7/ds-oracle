import { expect, it } from "vitest";
import { tsFallbackProps } from "./props";

it("tsFallbackProps reads destructured params of exported functions", () => {
  const src = `function Badge({ className, variant = "default", asChild = false, label, ...props }: Props) { return null }
function Hidden({ x }: { x: number }) { return null }`;
  expect(tsFallbackProps("badge.tsx", src, ["Badge"])).toEqual({
    Badge: [
      { name: "variant", type: "unknown", required: false, default: '"default"' },
      { name: "asChild", type: "unknown", required: false, default: "false" },
      { name: "label", type: "unknown", required: true },
    ],
  });
});
