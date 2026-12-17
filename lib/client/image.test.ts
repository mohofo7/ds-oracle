import { expect, it } from "vitest";
import { fitSize, MAX_FILE_BYTES, prepareImage } from "./image";

it("fitSize scales the long edge to 1568 px, keeps the aspect ratio and never upscales", () => {
  expect(fitSize(3136, 1000)).toEqual({ width: 1568, height: 500 });
  expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  expect(fitSize(1000, 4000)).toEqual({ width: 392, height: 1568 });
});

it("prepareImage refuses other types and files over 20 MB before reading them", async () => {
  await expect(prepareImage(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }))).rejects.toThrow("PNG, JPEG, WebP or GIF");
  await expect(prepareImage(new File([new Uint8Array(MAX_FILE_BYTES + 1)], "a.png", { type: "image/png" }))).rejects.toThrow("20 MB");
});
