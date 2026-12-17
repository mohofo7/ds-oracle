import { expect, it } from "vitest";
import { ImageSchema, imageErrorMessage, MAX_IMAGE_CHARS } from "./image";

it("ImageSchema accepts base64 of the four types and rejects others, data URLs and oversize data", () => {
  expect(ImageSchema.safeParse({ mediaType: "image/jpeg", data: "QUJD" }).success).toBe(true);
  expect(ImageSchema.safeParse({ mediaType: "image/svg+xml", data: "QUJD" }).success).toBe(false);
  expect(ImageSchema.safeParse({ mediaType: "image/png", data: "data:image/png;base64,QUJD" }).success).toBe(false);
  expect(ImageSchema.safeParse({ mediaType: "image/png", data: "A".repeat(MAX_IMAGE_CHARS + 1) }).success).toBe(false);
  expect(ImageSchema.safeParse({ mediaType: "image/png", data: "" }).success).toBe(false);
});

it("imageErrorMessage names the model and keeps the provider's message", () => {
  expect(imageErrorMessage("openai-compat:llama3.1", "400 bad")).toBe(
    "The model openai-compat:llama3.1 couldn't read the image. Pick a provider with a vision model. (400 bad)",
  );
});
