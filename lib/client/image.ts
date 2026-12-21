import { IMAGE_TYPES } from "../generate/image";
import type { ChatImage, ImageMediaType } from "../providers/types";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Claude's recommended long edge; larger images are scaled down by the API anyway. */
export const MAX_EDGE = 1568;
/** Small enough files are sent as they are, which keeps PNG text crisp. */
const KEEP_BYTES = 1024 * 1024;

export function fitSize(w: number, h: number, max = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(new Error("Couldn't read the image."));
    r.readAsDataURL(blob);
  });

/** Check, shrink and base64-encode an image in the browser before it is sent. */
export async function prepareImage(file: File): Promise<ChatImage> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Attach a PNG, JPEG, WebP or GIF image.");
  if (file.size > MAX_FILE_BYTES) throw new Error("That image is over 20 MB. Attach a smaller one.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Couldn't read the image.");
  });
  if (fitSize(bitmap.width, bitmap.height).width === bitmap.width && file.size <= KEEP_BYTES) {
    bitmap.close();
    return { mediaType: file.type as ImageMediaType, data: await base64(file) };
  }
  return { mediaType: "image/jpeg", data: await base64(await encodeScaled(bitmap, MAX_EDGE, "image/jpeg")) };
}

/** Scale the long edge down to `max` and re-encode; closes the bitmap. The blob's type may differ where the browser can't encode `type`. */
export async function encodeScaled(bitmap: ImageBitmap, max: number, type: "image/jpeg" | "image/webp"): Promise<Blob> {
  const { width, height } = fitSize(bitmap.width, bitmap.height, max);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#fff"; // JPEG has no transparency: transparent areas would turn black.
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.convertToBlob({ type, quality: 0.9 });
}
