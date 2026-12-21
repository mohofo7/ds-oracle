import { describe, expect, it } from "vitest";
import { emptyKit, type BrandKit } from "./kit";
import { toFrameBrand } from "./frame";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const kit: BrandKit = {
  ...emptyKit(),
  name: "Acme",
  theme: { primary: "#1e3a8a", radius: "md", fontBody: { kind: "file", family: "Acme Sans", data: "data:font/woff2;base64,d09GMg==" } },
  logo: { data: PNG, alt: "Acme logo" },
  images: [
    { name: "hero", label: "Team at work", data: PNG },
    { name: "office", label: "Our office", data: PNG },
  ],
};

describe("toFrameBrand", () => {
  it("maps images by name and keeps the logo alt", () => {
    const b = toFrameBrand(kit);
    expect(b.name).toBe("Acme");
    expect(b.logo).toEqual({ src: PNG, alt: "Acme logo" });
    expect(b.images).toEqual({ hero: { src: PNG, label: "Team at work" }, office: { src: PNG, label: "Our office" } });
  });
  it("carries the theme CSS, Mantine theme and font faces", () => {
    const b = toFrameBrand(kit);
    expect(b.css).toContain("--primary:#1e3a8a");
    expect(b.fontFaces).toContain('@font-face{font-family:"Acme Sans"');
    expect(b.mantine.primaryColor).toBe("brand");
  });
  it("an empty kit has no images and no logo", () => {
    const b = toFrameBrand(emptyKit());
    expect(b.images).toEqual({});
    expect(b.logo).toBeUndefined();
  });
});
