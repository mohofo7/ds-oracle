import type { BrandKit } from "./kit";
import { deriveTheme, type MantineThemeSpec } from "./theme";

/** What the preview frame needs to apply a kit and provide `@/brand`. */
export interface FrameBrand {
  name: string;
  logo?: { src: string; alt: string };
  images: Record<string, { src: string; label: string }>;
  /** shadcn token overrides; the frame injects it only in the shadcn frame. */
  css: string;
  mantine: MantineThemeSpec;
  /** Injected in both frames. */
  fontFaces: string;
}

/** `kit` must already be validated (parseKit / BrandKitSchema). */
export function toFrameBrand(kit: BrandKit): FrameBrand {
  const t = deriveTheme(kit.theme);
  return {
    name: kit.name,
    ...(kit.logo && { logo: { src: kit.logo.data, alt: kit.logo.alt } }),
    images: Object.fromEntries(kit.images.map((i) => [i.name, { src: i.data, label: i.label }])),
    css: t.shadcnCss,
    mantine: t.mantine,
    fontFaces: t.fontFaces,
  };
}
