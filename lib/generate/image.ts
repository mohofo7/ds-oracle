import { z } from "zod";
import type { ChatImage, ImageMediaType } from "../providers/types";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const satisfies readonly ImageMediaType[];
/** Base64 characters (~3 MB of image), under Vercel's ~4.5 MB body cap so oversize gets our 400, not a 413. */
export const MAX_IMAGE_CHARS = 4_000_000;

export const ImageSchema: z.ZodType<ChatImage> = z.object({
  mediaType: z.enum(IMAGE_TYPES),
  data: z.string().min(1).max(MAX_IMAGE_CHARS).regex(/^[A-Za-z0-9+/]+=*$/, "base64 without a data: prefix"),
});

/** The request text when the user attached an image and typed nothing. */
export const IMAGE_ONLY_REQUEST = "Rebuild the UI in the attached image.";

/** We can't tell a "no vision" error from others, so any failure of an image request gets this hint. */
export const imageErrorMessage = (providerId: string, message: string) =>
  `The model ${providerId} couldn't read the image. Pick a provider with a vision model. (${message})`;
