import type { LibraryId } from "../libraries";
import type { BrandKit } from "./kit";
import { deriveTheme } from "./theme";

const str = JSON.stringify;

/** `brand.tsx`: implements `@/brand` with the kit's assets inline and exports its theme. `kit` must be validated. */
export function brandModuleSource(kit: BrandKit, library: LibraryId): string {
  const t = deriveTheme(kit.theme);
  const mantine = library === "mantine";
  const images = Object.fromEntries(kit.images.map((i) => [i.name, { src: i.data, label: i.label }]));
  const wiring = mantine
    ? `// 2. Pass the theme to your provider: <MantineProvider theme={brandTheme}>.${t.fontFaces ? `\n//    Add brandFontCss to a global stylesheet or a <style> tag for the uploaded fonts.` : ""}`
    : `// 2. Add brandCss after your shadcn theme CSS (a global stylesheet or a <style> tag in the root layout).`;
  return `// Brand kit for the generated component: the "@/brand" module and the theme.
// 1. Save this file as brand.tsx and map "@/brand" to it, e.g. in tsconfig.json:
//    "compilerOptions": { "paths": { "@/brand": ["./brand.tsx"] } }
${wiring}
import type { ImgHTMLAttributes } from "react";
${mantine ? `import { createTheme } from "@mantine/core";\n` : ""}
const brandName: string = ${str(kit.name)};
const logo: { src: string; alt: string } | null = ${kit.logo ? `{ src: ${str(kit.logo.data)}, alt: ${str(kit.logo.alt)} }` : "null"};
const images: Record<string, { src: string; label: string }> = ${str(images)};

// <img> is a void element: React throws if it gets children.
const imgProps = (props: ImgHTMLAttributes<HTMLImageElement>) => {
  const p = { ...props };
  delete p.children;
  return p;
};

export function Logo(props: ImgHTMLAttributes<HTMLImageElement>) {
  if (logo) return <img {...imgProps(props)} src={logo.src} alt={logo.alt} />;
  return <span className={props.className} style={{ fontWeight: 700, ...props.style }}>{brandName || "Logo"}</span>;
}

export function BrandImage({ name, ...props }: { name: ${kit.images.length ? kit.images.map((i) => str(i.name)).join(" | ") : "string"} } & ImgHTMLAttributes<HTMLImageElement>) {
  const img = images[name];
  return img ? <img {...imgProps(props)} src={img.src} alt={props.alt ?? img.label} /> : null;
}

${
  mantine
    ? `export const brandTheme = createTheme(${str(t.mantine)} as const);\n${t.fontFaces ? `\nexport const brandFontCss = ${str(t.fontFaces)};\n` : ""}`
    : `export const brandCss = ${str(t.fontFaces + t.shadcnCss)};\n`
}`;
}
