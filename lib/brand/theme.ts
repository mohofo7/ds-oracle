import { BUILTIN_FONTS, type BrandKit, type FontRef, type Radius } from "./kit";

export const RADIUS: Record<Radius, { shadcn: string; mantine: string }> = {
  none: { shadcn: "0rem", mantine: "0" },
  sm: { shadcn: "0.3rem", mantine: "sm" },
  md: { shadcn: "0.625rem", mantine: "md" },
  lg: { shadcn: "1rem", mantine: "lg" },
  full: { shadcn: "1.5rem", mantine: "xl" },
};

export interface MantineThemeSpec {
  primaryColor: "brand";
  primaryShade: { light: number; dark: number };
  /** Text on primary-filled components flips to black when the primary is light. */
  autoContrast: true;
  colors: { brand: string[] };
  defaultRadius: string;
  fontFamily: string;
  headings: { fontFamily: string };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const mix = (hex: string, target: number, t: number) => toHex(rgb(hex).map((v) => v + (target - v) * t));

function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const onColor = (hex: string): "#ffffff" | "#000000" =>
  contrastRatio(hex, "#ffffff") >= contrastRatio(hex, "#000000") ? "#ffffff" : "#000000";

// The kit is untrusted: keep only characters that cannot break out of a CSS string.
const safeFamily = (f: string) => f.replace(/[^A-Za-z0-9 _-]/g, "").trim() || "BrandFont";

const stack = (f: FontRef) =>
  f.kind === "builtin" ? BUILTIN_FONTS[f.id].stack : `"${safeFamily(f.family)}", ${BUILTIN_FONTS.sans.stack}`;

const fontFace = (f: FontRef) =>
  f.kind === "file" ? `@font-face{font-family:"${safeFamily(f.family)}";src:url(${f.data});font-display:swap}` : "";

export function deriveTheme(theme: BrandKit["theme"]): {
  shadcnCss: string;
  mantine: MantineThemeSpec;
  fontFaces: string;
  warning?: string;
} {
  const { primary, radius, fontBody, fontHeading } = theme;
  const darkPrimary = mix(primary, 255, 0.25);
  const body = stack(fontBody);
  const heading = fontHeading ? stack(fontHeading) : body;
  const block = (p: string) => `--primary:${p};--primary-foreground:${onColor(p)};--ring:${p};`;
  const shadcnCss =
    `:root{${block(primary)}--radius:${RADIUS[radius].shadcn};--font-sans:${body};` +
    (fontHeading ? `--font-heading:${heading};` : "") +
    `}.dark{${block(darkPrimary)}}`;

  const brand = [
    ...[0.9, 0.75, 0.6, 0.4, 0.2].map((t) => mix(primary, 255, t)),
    primary,
    primary,
    ...[0.15, 0.3, 0.45].map((t) => mix(primary, 0, t)),
  ];

  const ratio = contrastRatio(primary, "#ffffff");
  return {
    shadcnCss,
    mantine: {
      primaryColor: "brand",
      primaryShade: { light: 6, dark: 4 },
      autoContrast: true,
      colors: { brand },
      defaultRadius: RADIUS[radius].mantine,
      fontFamily: body,
      headings: { fontFamily: heading },
    },
    fontFaces: [fontBody, fontHeading].map((f) => (f ? fontFace(f) : "")).join(""),
    ...(ratio < 3 && { warning: `Primary color has low contrast on white (${ratio.toFixed(1)}:1, needs 3:1).` }),
  };
}
