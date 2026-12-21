import { IMAGE_TYPES } from "../generate/image";
import { encodeScaled, MAX_FILE_BYTES } from "./image";

/** Long edge of kit images: sharp on a wide hero, small enough that a few fit the 2 MB kit. */
const BRAND_EDGE = 1600;
const FONT_TYPES: Record<string, string> = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf" };

async function dataUrl(blob: Blob, type: string): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

/** A kit image as a data URL: raster scaled and re-encoded, SVG (logo only) kept as it is. */
export async function prepareBrandImage(file: File, opts: { allowSvg: boolean }): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error("That image is over 20 MB. Choose a smaller one.");
  if (opts.allowSvg && file.type === "image/svg+xml") return dataUrl(file, file.type);
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error(`Choose a PNG, JPEG, WebP or GIF${opts.allowSvg ? " or SVG" : ""} image.`);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Couldn't read the image.");
  });
  const blob = await encodeScaled(bitmap, BRAND_EDGE, "image/webp"); // keeps transparency, unlike JPEG
  return dataUrl(blob, blob.type);
}

/** A font file as a data URL; the family is the file name without its extension. */
export async function prepareFont(file: File): Promise<{ family: string; data: string }> {
  const m = /^(.+)\.(woff2|woff|ttf)$/i.exec(file.name);
  if (!m) throw new Error("Choose a woff2, woff or ttf font file.");
  return { family: m[1].slice(0, 60), data: await dataUrl(file, FONT_TYPES[m[2].toLowerCase()]) };
}

/** A kit image name (`/^[a-z][a-z0-9-]{0,31}$/`), or "" when nothing usable is left. */
export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 32).replace(/-+$/, "");
