# Saved designs and design files: design

Date: 2026-12-23. Saving was approved by the owner ("Looks good"). For sharing, the owner asked for a file instead of
the proposed link: "We could export it in a file and continue somewhere else."

## Intent

A reload used to lose everything in the studio. Designs should survive it, and one should be able to move to another
browser and continue there. It comes first on the roadmap because the later features (fix an existing screen, states,
variations) need a place to keep their results.

## Goals

1. Each design is saved in the browser as it changes: chat, versions, plan, code, screenshot, library, model, guideline
   switches. A reload reopens the design that tab was showing.
2. "My designs" lists saved designs, newest first, to reopen or delete. "New" no longer loses the old design.
3. "Export design" downloads the whole design as JSON. "Import design" opens it as a new copy, with follow-ups working.

Non-goals: accounts, server storage, sync, share links, merging two copies.

## Approaches

| Way | Trade-off |
|---|---|
| **File (picked by the owner)** | No length limit, so it carries the screenshot and versions. Has to be sent and imported by hand. |
| Link with the design in its #fragment | One click to open, but long (1,800 to 8,900 characters for the gallery runs) and without the screenshot. |
| Short link to a stored design | Best to share, but needs a database, which the spec rules out. |

## Decisions

- **IndexedDB**, because a screenshot can be 3 MB and localStorage holds about 5 MB in all. The open design's id is in
  sessionStorage, so two tabs can work on different designs.
- **Left out of both**: pasted guidelines and the brand kit. Both are kept per tab by earlier decisions, and the kit has
  its own export.
- **An imported file is untrusted.** Its shape is checked with zod (links must be https, the image must be base64, at
  most 20 MB) and its code runs only in the sandboxed frame. Two gaps mattered once code can come from someone else, and
  are closed here: the frame could navigate itself to another site with data in the URL (`frame-src` on the app's pages),
  and it could post to `/api/generate` without a CORS preflight on a server with no access code (JSON content type required).
- A running turn is saved when it ends. Reloading during a turn goes back to the state before it.
