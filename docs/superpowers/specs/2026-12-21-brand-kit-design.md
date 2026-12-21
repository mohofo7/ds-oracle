# Brand kit: org assets and global theme for generated designs

Date: 2026-12-21. Status: draft for approval.

## Intent

Generated designs today look like the stock library (shadcn's neutral theme, Mantine's defaults). The user wants them to look like a real organization's product: its logo, a few of its images, its fonts, and a global theme (brand color, radius, typography) that replaces the library's default look. That makes mockups more believable as a portfolio demo and more useful for real work.

An organization shares one brand. The app has no accounts and no database, so the brand travels as a **brand kit file**: someone builds it in the studio, exports one JSON file with the assets inside, and teammates import it into their own session. (Decided by the user.)

## Goals

- In the studio, create or import a brand kit: org name, primary color, radius, body font and heading font, a logo, and up to a handful of images with a one-line label each.
- Every design in the session renders with the kit: theme overrides the library tokens in the preview, the logo and images appear where the model placed them.
- Switching or editing the kit re-skins existing designs without regenerating them.
- Export the kit as a file; import a kit file.
- Exported code keeps the brand: the download includes what the `.tsx` needs to render with the brand in a real project.
- Works for both libraries (shadcn and Mantine), in light and dark.

## Non-goals

- No server-side storage of kits, no org accounts, no per-org access codes (user picked the kit file over these).
- No custom icon sets. Icons stay lucide (shadcn) / Tabler-style as today. (User agreed.)
- No extracting a theme from a screenshot. The screenshot thread may add that later; the kit's theme is a plain data object so it can.
- No brand in the gallery: gallery entries keep rendering with the stock theme (my call: they were generated without a kit and are a fixed showcase).
- No eval changes: evals run without a kit, so their numbers stay comparable.

## Anti-goals (would make this a failure even if it works)

- Brand values baked into generated code (hex colors, data URLs in the TSX). That breaks the no-raw-colors lint, wastes tokens, and forces regeneration on every kit change.
- Kit images or fonts sent to the server or the model. Only the org name and image labels go there.
- Anything that loosens the preview sandbox (CSP, `sandbox="allow-scripts"`, opaque origin).

## Constraints

- No auth, no database, API keys only on the server (project rules).
- Generated code runs only in the sandboxed iframe. Its CSP allows images and fonts only from itself or as `data:`/`blob:` (`lib/preview-csp.ts`), so assets enter the frame as data via `postMessage`.
- The kit file is untrusted input (it comes from a teammate). Validate it fully on import.
- Vitest unit tests for every non-trivial module; README updated.

## Approaches

- **A. Apply the brand at render time (picked by the user).** Generated code stays brand-neutral: it uses token names as today and imports assets from one fixed virtual module, `@/brand`. The preview fills that module with the kit's files and applies the theme. Re-skins without regenerating; keeps the lint and prompts nearly as they are.
- **B. Bake the brand into the code.** The model writes brand colors and asset paths into the TSX. One-file export, but breaks the raw-color lint, costs tokens, and every kit change means regenerating. Rejected: works against why the user wants this.
- (Server-side brands and per-org access codes were considered for sharing and rejected by the user in favor of the kit file.)

## Design (approach A)

### The kit (data)

A versioned JSON object, validated with zod on import and on load from storage:

```ts
interface BrandKit {
  version: 1;
  name: string;                 // org name, <= 60 chars
  theme: {
    primary: string;            // one color, as hex "#rrggbb" (input only; never reaches generated code)
    radius: "none" | "sm" | "md" | "lg" | "full";
    fontBody: FontRef;
    fontHeading?: FontRef;      // defaults to fontBody
  };
  logo?: { data: string; alt: string };           // data: URL, PNG/JPEG/WebP/SVG
  images: { name: string; label: string; data: string }[];  // name: slug, unique; label <= 120 chars; at most 8
}
type FontRef = { kind: "builtin"; id: string } | { kind: "file"; family: string; data: string }; // data: URL, woff2/woff/ttf
```

- Whole file capped at about 2 MB. Images are scaled down in the browser on add (long edge around 1600 px, re-encoded), reusing the approach in `lib/client/image.ts`. Logo SVGs are kept as SVG (an SVG in `<img>` cannot run scripts).
- Import accepts only `data:` URLs with the listed image and font MIME types. Anything else is rejected with a clear message.
- Built-in fonts: a short list of system font stacks (sans, serif, rounded, mono) that need no files, so nothing remote is loaded. My call; uploading a font file covers real brand fonts.
- The kit lives in the browser for the session (`sessionStorage`, like pasted guidelines). My call; a new tab means importing again.

### Studio

- A "Brand" panel (beside the existing settings): org name, color picker for primary, radius choice, font pickers (built-in or upload), logo upload, image list (upload, label, remove), Export kit and Import kit buttons, and Clear.
- Theme derivation: from the one primary color, derive the text-on-primary color (black or white, whichever contrasts more) and dark-mode variants. For Mantine, derive a 10-shade palette. The panel warns when the primary color fails contrast against the background (WCAG 3:1 for UI), since the model never chose the color and can't fix it.
- With no kit, everything behaves exactly as today.

### What the model sees

- When a kit is active, the request body carries only `{ name, hasLogo, images: [{ name, label }] }`. No pixels, colors or fonts. The server validates lengths and counts.
- The planner and generator prompts get a short brand section: the org name to use in copy, and the `@/brand` API with the available image names and labels, e.g. "use `<Logo />` in headers and sign-in screens; use `<BrandImage name="hero" />` where an image fits; don't invent image names".
- Mantine (my call): today the prompt asks for named colors (`color="blue"`), which would override the brand. When a kit is active, the Mantine style rules say: leave `color` unset on primary actions and accents so they take the brand's primary color; use named colors only for meaning (red for danger, green for success, yellow for warning). shadcn needs no change, since it already uses `bg-primary` and friends.
- Without a kit, the prompts are unchanged, so eval numbers stay comparable.

### `@/brand` module

- API: `Logo` (an `img` with the kit's alt text, sized by `className`/props) and `BrandImage` (`name` typed as the union of the kit's image names, plus normal `img` props). Exact props are the builder's call.
- Typecheck: a generated `.d.ts` for `@/brand` per request, so a wrong image name is a type error the repair loop can fix. Without a kit, `name` is `string`.
- Lint: `@/brand` is always an allowed import (the prompt only mentions it when a kit is active). A bare `<img>` with a raw `src` is not flagged by this feature (out of scope).
- Preview: the frame always registers `@/brand`, built from the kit data it received, or empty when there is none.
- **Kit changed, cleared, or missing an image** (my call): designs never break. `<Logo />` with no logo renders the org name as text (or a neutral "Logo" box with no kit). `<BrandImage>` with an unknown name renders a neutral placeholder box showing its name. A kit change re-skins the preview only; it does not re-run validation or call the model.

### Preview theming

- New message into the frame, e.g. `{ type: "brand", kit }` (theme + asset data), next to the existing `theme` (dark) message. The frame re-mounts the last design when it changes.
- shadcn: inject a style element that overrides the CSS variables (`--primary`, `--primary-foreground`, `--ring`, `--radius`, font variables, and the dark-mode equivalents under `.dark`). Fonts from files become `@font-face` rules with `data:` sources.
- Mantine: pass a theme built with `createTheme` (brand palette as `primaryColor`, `defaultRadius`, `fontFamily`, `headings.fontFamily`) to the `MantineProvider` the frame already mounts.

### Contrast problems in the repair loop

My call: with a kit active, axe `color-contrast` violations are shown in the problems list but not sent to the model and not counted toward success, since the brand color decides them and the model can't change it. The Brand panel's contrast warning is where the user fixes it. Without a kit, nothing changes.

### Export

- "Download .tsx" stays. With a kit active, a second file downloads with it: `brand.tsx`, which implements `@/brand` (asset data inline) and exports the theme (a CSS string for shadcn, a Mantine theme object for Mantine), with a header comment on how to wire it in. My call: two plain files beat adding a zip dependency.
- "Export kit" downloads `<org>-brand-kit.json`.

### Compatibility with image input

The screenshot feature attaches an image to the request; the kit is separate and both can be active. If a screenshot shows a logo, the model should still use `<Logo />` when a kit has one (one line in the prompt).

## Left to the builder

- Exact color math for derived shades and dark variants (oklch is a good fit for shadcn).
- The `@/brand` component props, file names, and module layout.
- Panel layout within the studio's current style.
- Test split, plus one e2e step that imports a kit and checks the preview shows the logo.
