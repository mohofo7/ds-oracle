import { describe, expect, it } from "vitest";
import { emptyKit } from "./kit";
import { contrastRatio, deriveTheme, onColor } from "./theme";

const theme = (over: Partial<ReturnType<typeof emptyKit>["theme"]> = {}) => ({ ...emptyKit().theme, ...over });

describe("contrast", () => {
  it("computes WCAG ratio", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 1);
    expect(contrastRatio("#336699", "#336699")).toBe(1);
  });
  it("picks the higher-contrast foreground", () => {
    expect(onColor("#ffff00")).toBe("#000000");
    expect(onColor("#1e3a8a")).toBe("#ffffff");
  });
});

describe("deriveTheme", () => {
  it("shadcnCss sets primary tokens for light and dark", () => {
    const { shadcnCss } = deriveTheme(theme({ radius: "lg" }));
    expect(shadcnCss).toContain(":root{");
    expect(shadcnCss).toContain(".dark{");
    for (const part of shadcnCss.split(".dark{")) {
      expect(part).toContain("--primary:");
      expect(part).toContain("--primary-foreground:");
      expect(part).toContain("--ring:");
    }
    expect(shadcnCss).toContain("--radius:1rem");
    expect(shadcnCss).toContain("--font-sans:system-ui");
  });
  it("emits --font-heading only when set", () => {
    expect(deriveTheme(theme()).shadcnCss).not.toContain("--font-heading");
    const t = theme({ fontHeading: { kind: "builtin", id: "serif" } });
    expect(deriveTheme(t).shadcnCss).toContain("--font-heading:Georgia");
  });
  it("mantine palette has 10 shades with the input color among them", () => {
    const { mantine } = deriveTheme(theme({ primary: "#1e3a8a", radius: "lg" }));
    expect(mantine.colors.brand).toHaveLength(10);
    expect(mantine.colors.brand).toContain("#1e3a8a");
    expect(mantine.defaultRadius).toBe("lg");
    expect(mantine.primaryShade).toEqual({ light: 6, dark: 4 });
    expect(mantine.autoContrast).toBe(true);
  });
  it("file fonts become @font-face with the data URL", () => {
    const { fontFaces } = deriveTheme(
      theme({ fontBody: { kind: "file", family: "Acme Sans", data: "data:font/woff2;base64,AAAA" } }),
    );
    expect(fontFaces).toContain("@font-face");
    expect(fontFaces).toContain("src:url(data:font/woff2");
    expect(fontFaces).toContain('font-family:"Acme Sans"');
  });
  it("sanitizes untrusted font family names", () => {
    const evil = 'x";}body{display:none}/*';
    const out = deriveTheme(theme({ fontBody: { kind: "file", family: evil, data: "data:font/woff2;base64,AAAA" } }));
    for (const s of [out.fontFaces, out.shadcnCss, out.mantine.fontFamily]) {
      expect(s).not.toMatch(/[;}{]body|display:none|\/\*/);
    }
    const empty = deriveTheme(theme({ fontBody: { kind: "file", family: '";}', data: "data:font/woff2;base64,AAAA" } }));
    expect(empty.fontFaces).toContain('"BrandFont"');
  });
  it("warns when primary has under 3:1 contrast on white", () => {
    expect(deriveTheme(theme({ primary: "#ffff00" })).warning).toMatch(/contrast/i);
    expect(deriveTheme(theme({ primary: "#1e3a8a" })).warning).toBeUndefined();
  });
});
