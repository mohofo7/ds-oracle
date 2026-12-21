# Demo video script (about 2 minutes)

Record with a real model (`.env` with your key), `pnpm dev`, a 1440×900 browser window, and the system in
light mode. Run `pnpm ingest` first so search hints and `/search` work.

| Time | Show | Say |
|---|---|---|
| 0:00–0:12 | The empty studio | "Design System Oracle turns a plain-language request into UI code that uses only a real component library, checks it, and shows it live." |
| 0:12–0:35 | Type "Settings page with a profile form and a danger zone to delete the account", press Generate. The plan, then the code streaming. | "A planner picks components from the library's catalog, helped by semantic search. The generator gets the full API of only those components and writes one TSX file." |
| 0:35–0:55 | The chat line "Problems per attempt: … → 0", the Problems panel if any, the preview | "Each result is type-checked against the library's own types, linted for raw colors and bare HTML, rendered in a sandboxed iframe and audited with axe. Problems go back to the model, up to three times." |
| 0:55–1:15 | Hover the delete button (label shows `Button · line N`), Pick elements, click it, type "Make it require typing the account name to confirm", Send | "Click-to-edit: the preview knows each element's source line, so a follow-up applies to just that element." |
| 1:15–1:30 | Edit a label in the code pane; the preview updates. Open History, restore v1. | "The code is editable and re-checked as you type; every turn is a version you can restore." |
| 1:30–1:45 | New, switch Library to Mantine, generate "Login screen with email, password and remember me" | "The same pipeline works for a second library, Mantine, ingested through the same path." |
| 1:45–2:00 | Dark mode and Mobile; Copy / Download .tsx; then the /search page with scores | "Export the file, check it on mobile and in dark mode. Providers are pluggable: Claude, any OpenAI-compatible API, or a local model." |

For a site without live generation, show `/gallery` instead: pick a run, step from Draft to the last repair, and the preview follows.

To refresh the README GIF: `pnpm demo:record` (fake model, no key needed), or with the app running on your `.env`, `DEMO_URL=http://127.0.0.1:3000 pnpm demo:record` for real model output.
