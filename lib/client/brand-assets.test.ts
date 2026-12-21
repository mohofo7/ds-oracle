import { expect, it } from "vitest";
import { prepareBrandImage, prepareFont, slugify } from "./brand-assets";

it("prepareFont takes woff2, woff or ttf and names the family after the file", async () => {
  await expect(prepareFont(new File(["x"], "a.otf"))).rejects.toThrow(/woff2, woff or ttf/);
  const f = await prepareFont(new File([new Uint8Array([1, 2, 3])], "Inter.woff2"));
  expect(f.family).toBe("Inter");
  expect(f.data).toBe("data:font/woff2;base64,AQID");
});

it("prepareBrandImage refuses SVG unless allowed", async () => {
  await expect(prepareBrandImage(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }), { allowSvg: false })).rejects.toThrow(/PNG, JPEG, WebP or GIF/);
  await expect(prepareBrandImage(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }), { allowSvg: true })).resolves.toBe("data:image/svg+xml;base64,PHN2Zy8+");
});

it("slugify makes a valid image name from a file name", () => {
  expect(slugify("Team Photo (1).JPG")).toBe("team-photo-1-jpg");
  expect(slugify("2024 hero")).toBe("hero");
  expect(slugify("???")).toBe("");
  expect(slugify("a".repeat(40))).toHaveLength(32);
});
