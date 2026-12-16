import fs from "node:fs";
import path from "node:path";
import type { Gallery } from "../gallery";

/** data/gallery.json (or GALLERY_PATH, which the e2e tests point at a fixture). Empty when missing. */
export function readGallery(): Gallery {
  const p = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.GALLERY_PATH ?? "data/gallery.json");
  if (!fs.existsSync(/*turbopackIgnore: true*/ p)) return { entries: [] };
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf8")) as Gallery;
}
