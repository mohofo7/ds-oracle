import { z } from "zod";

export const MAX_KIT_BYTES = 2_000_000;
export const MAX_IMAGES = 8;

export type BuiltinFontId = "sans" | "serif" | "rounded" | "mono";

export const BUILTIN_FONTS: Record<BuiltinFontId, { label: string; stack: string }> = {
  sans: { label: "Sans", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  serif: { label: "Serif", stack: 'Georgia, "Times New Roman", serif' },
  rounded: { label: "Rounded", stack: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif' },
  mono: { label: "Mono", stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
};

export type Radius = "none" | "sm" | "md" | "lg" | "full";
export type FontRef = { kind: "builtin"; id: BuiltinFontId } | { kind: "file"; family: string; data: string };

export interface BrandKit {
  version: 1;
  name: string;
  theme: { primary: string; radius: Radius; fontBody: FontRef; fontHeading?: FontRef };
  logo?: { data: string; alt: string };
  images: { name: string; label: string; data: string }[];
}

const dataUrl = (mimes: string[]) =>
  z.string().regex(
    new RegExp(`^data:(${mimes.map((m) => m.replace(/[+/]/g, "\\$&")).join("|")});base64,[A-Za-z0-9+/=]+$`),
    `must be a base64 data URL (${mimes.join(", ")})`,
  );

const RASTER = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const imageData = dataUrl(RASTER);
const logoData = dataUrl([...RASTER, "image/svg+xml"]);
const fontData = dataUrl(["font/woff2", "font/woff", "font/ttf"]);

const name = z.string().max(60);
const label = z.string().max(120);
const imageName = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "must be lowercase letters, digits and dashes");

const FontRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("builtin"), id: z.enum(["sans", "serif", "rounded", "mono"]) }),
  z.object({ kind: z.literal("file"), family: z.string().min(1).max(60), data: fontData }),
]);

export const BrandKitSchema: z.ZodType<BrandKit> = z.object({
  version: z.literal(1),
  name,
  theme: z.object({
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/, "must be #rrggbb"),
    radius: z.enum(["none", "sm", "md", "lg", "full"]),
    fontBody: FontRefSchema,
    fontHeading: FontRefSchema.optional(),
  }),
  logo: z.object({ data: logoData, alt: label }).optional(),
  images: z
    .array(z.object({ name: imageName, label, data: imageData }))
    .max(MAX_IMAGES)
    .refine((a) => new Set(a.map((i) => i.name)).size === a.length, "duplicate image names"),
});

export function parseKit(text: string): BrandKit {
  if (text.length > MAX_KIT_BYTES) throw new Error("Brand kit is larger than 2 MB.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("This is not a brand kit file (invalid JSON).");
  }
  const r = BrandKitSchema.safeParse(json);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new Error(`Brand kit: ${i.path.join(".") || "file"} ${i.message}`);
  }
  return r.data;
}

export interface BrandSummary {
  name: string;
  hasLogo: boolean;
  images: { name: string; label: string }[];
}

export const BrandSummarySchema: z.ZodType<BrandSummary> = z.object({
  name,
  hasLogo: z.boolean(),
  images: z.array(z.object({ name: imageName, label })).max(MAX_IMAGES),
});

export const summarize = (kit: BrandKit): BrandSummary => ({
  name: kit.name,
  hasLogo: !!kit.logo,
  images: kit.images.map(({ name, label }) => ({ name, label })),
});

export const emptyKit = (): BrandKit => ({
  version: 1,
  name: "",
  theme: { primary: "#0f172a", radius: "md", fontBody: { kind: "builtin", id: "sans" } },
  images: [],
});
