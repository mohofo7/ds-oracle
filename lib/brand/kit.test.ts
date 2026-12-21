import { describe, expect, it } from "vitest";
import { MAX_KIT_BYTES, emptyKit, parseKit, summarize, type BrandKit } from "./kit";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SVG = "data:image/svg+xml;base64,PHN2Zy8+";
const WOFF2 = "data:font/woff2;base64,d09GMg==";

const kit = (): BrandKit => ({
  version: 1,
  name: "Acme",
  theme: {
    primary: "#336699",
    radius: "lg",
    fontBody: { kind: "file", family: "Acme Sans", data: WOFF2 },
    fontHeading: { kind: "builtin", id: "serif" },
  },
  logo: { data: PNG, alt: "Acme logo" },
  images: [{ name: "hero", label: "Hero photo", data: PNG }],
});

const withImages = (images: BrandKit["images"]) => JSON.stringify({ ...kit(), images });

describe("parseKit", () => {
  it("round-trips a valid kit", () => {
    expect(parseKit(JSON.stringify(kit()))).toEqual(kit());
  });

  it("rejects non-JSON", () => {
    expect(() => parseKit("hello")).toThrow(/not a brand kit file/i);
  });

  it("rejects files over 2 MB", () => {
    expect(() => parseKit("x".repeat(MAX_KIT_BYTES + 1))).toThrow(/2 MB/);
  });

  it("rejects non-data URLs", () => {
    for (const data of ["https://x/y.png", "javascript:alert(1)"]) {
      expect(() => parseKit(withImages([{ name: "hero", label: "h", data }]))).toThrow(/Brand kit/);
    }
  });

  it("rejects SVG images but accepts an SVG logo", () => {
    expect(() => parseKit(withImages([{ name: "hero", label: "h", data: SVG }]))).toThrow(/Brand kit/);
    const k = { ...kit(), logo: { data: SVG, alt: "x" } };
    expect(parseKit(JSON.stringify(k)).logo?.data).toBe(SVG);
  });

  it("rejects duplicate image names and more than 8 images", () => {
    const img = (name: string) => ({ name, label: "l", data: PNG });
    expect(() => parseKit(withImages([img("a"), img("a")]))).toThrow(/duplicate/i);
    const nine = "abcdefghi".split("").map(img);
    expect(() => parseKit(withImages(nine))).toThrow(/Brand kit/);
  });

  it("rejects a primary that is not #rrggbb", () => {
    const k = kit();
    k.theme.primary = "red";
    expect(() => parseKit(JSON.stringify(k))).toThrow(/primary/);
  });
});

describe("summarize", () => {
  it("drops all data", () => {
    const s = summarize(kit());
    expect(JSON.stringify(s)).not.toContain("data:");
    expect(s).toEqual({ name: "Acme", hasLogo: true, images: [{ name: "hero", label: "Hero photo" }] });
  });

  it("works on an empty kit", () => {
    expect(summarize(emptyKit())).toEqual({ name: "", hasLogo: false, images: [] });
  });
});
