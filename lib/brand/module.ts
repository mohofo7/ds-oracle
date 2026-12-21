/** The virtual module generated code imports brand assets from; the preview frame provides it. */
export const BRAND_MODULE = "@/brand";
export const BRAND_DTS_PATH = "/brand/index.d.ts";

/** Declarations for `@/brand`; `BrandImage`'s `name` is limited to the kit's image names when there are any. */
export function brandDts(imageNames: string[]): string {
  const name = imageNames.length ? imageNames.map((n) => JSON.stringify(n)).join(" | ") : "string";
  return `import * as React from "react";
export function Logo(props: React.ImgHTMLAttributes<HTMLImageElement>): React.JSX.Element;
export function BrandImage(props: { name: ${name} } & React.ImgHTMLAttributes<HTMLImageElement>): React.JSX.Element;
`;
}
