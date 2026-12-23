# Bring your own components

Status: built without waiting for a design OK, as MHosein asked ("don't wait for me"). Easy to change in review.

## Goal
Use the studio with your own React components instead of stock shadcn/ui or Mantine: the plan, the code, the checks and the
preview all use them.

## Decisions
- **In the browser, per person.** You pick a folder in the studio. Nothing is stored on the server, like the brand kit and
  saved designs. The other option, a local `pnpm ingest --library ./path`, would only work for people who run the repo.
- **React + TypeScript + Tailwind components.** The preview has no network, so components can only import each other and the
  packages the preview already ships (`lib/system/packages.ts`: Radix, Base UI, cva, clsx, tailwind-merge, lucide, cmdk, ...).
  A component that needs anything else is left out, and the studio says which one and why.
- **It is an overlay on the shadcn frame, not a third `LibraryId`.** The rules (Tailwind, color tokens, lucide icons) are the
  same; only the catalog, the colors, the modules and the types differ.
- **The source never goes to the server or the model.** Only names, descriptions, props and color names do.
- **The components are saved with the design and are in its export file**, because the design can't render without them.

## How it works
1. `lib/client/system-files.ts` turns the picked files into a `System` (name, import path, files). The import path is guessed
   from how the files import each other and can be edited.
2. The analysis worker reads it (`lib/system/read.ts`) with the TypeScript compiler. It never runs the code. Out come:
   the catalog (exports, props, JSDoc descriptions and `@example`s), the color names from the CSS, compiled modules for the frame,
   types for the checker, and the list of files left out.
3. The frame gets the modules and the CSS in one message and loads modules on first import. The sandbox and CSP are unchanged.
4. `/api/generate` takes `system` (checked by zod, with size limits) and uses it as the catalog. Search is off: the index is
   shadcn's.

## CSS
All `.css` files are used. `@import`, `@plugin`, `@config`, `@source` and `@tailwind` are dropped, since nothing can be loaded.
Tailwind 3 style colors (`--primary: 222 47% 11%`) become `hsl(...)`. Colors named in `@theme` (or shadcn's names set in
`:root`) are the only ones the model may use; without any, shadcn's defaults apply.

## Limits
- No npm install, `next/*`, images, CSS modules, Tailwind 3 config files or plain JavaScript components.
- The preview uses its own package versions. Components written for another major version are left out when their types show it.
- Up to 300 files, 1.5 MB, 150 components.
