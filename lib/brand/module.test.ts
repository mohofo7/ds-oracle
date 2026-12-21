import { expect, it } from "vitest";
import { brandDts } from "./module";

it("brandDts types BrandImage name as the kit's image names, or string without any", () => {
  expect(brandDts(["a", "b"])).toContain('name: "a" | "b"');
  expect(brandDts([])).toContain("name: string");
});
