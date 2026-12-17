# Image input — design

Date: 2026-12-17. Status: approved by the owner in conversation (2026-12-17).

## Intent

The owner wants to give the studio an image (a screenshot of another app, a mockup, a sketch) and get that
screen rebuilt with the design system selected in the studio (shadcn or Mantine), through the same pipeline
as text requests: plan, retrieval, generation, validation and repair, live preview.

How close to the image (owner's words): "Follow that as much as we follow the design system and guidelines."
Reading used here: the image decides **what** is on screen and **where** (layout, structure, hierarchy,
visible text, which controls exist); the design system decides **how it looks** (components, tokens, type,
spacing scale); the active guidelines decide **how it behaves** and win where the image breaks one (an
unlabeled field, low contrast, two primary buttons). Nothing from the image overrides the library rules.

Why (Claude's reading, not corrected by the owner): turn screenshots of other products, or the owner's own
sketches, into real code in their design system. It also extends the "tool they use" and portfolio goals.

## Goals

1. Studio: attach one image to the first request, by button, paste or drag-and-drop. A thumbnail with a
   remove (×) control shows before sending. Text becomes optional when an image is attached.
2. Both the planner and the generator see the image. Revisions of the same UI (repair rounds and follow-up
   instructions) also send it, so "make it closer to the screenshot" works.
3. Both chat adapters send images: `anthropic` (image content blocks) and `openai-compat` (`image_url`
   parts with a data URL).
4. A model that can't read images fails clearly: the studio shows "The model <id> couldn't read the image.
   Pick a provider with a vision model." plus the provider's own message. No raw stack, no key.
5. Colors from the screenshot are never copied as raw values; existing lint rules already reject raw
   colors, and the prompt says to map them to tokens.

## Non-goals

- No image eval set and no image runs in `/gallery` (possible follow-up).
- No storing images anywhere: not on disk, not in logs, not in version history beyond the tab's memory.
- No multiple images per request, no Figma import, no image output in generated code (photos and logos in
  the screenshot become placeholders built from library components, since external URLs stay banned).
- No new provider config such as a `CHAT_VISION` flag; we learn a model lacks vision from its error.

## Anti-goals

- A result that copies the screenshot's look (hex colors, its fonts, pixel spacing) instead of the design
  system. That would defeat the point of the app.
- Keys or images reaching logs, or keys reaching the browser.

## Constraints

- Spec ground rules: minimal, Vitest tests for non-trivial modules, README update, keys server-side only,
  generated code runs only in the sandbox.
- Vercel caps request bodies at about 4.5 MB, so the browser shrinks the image before upload.
- Only an Anthropic key exists; real vision calls can't be made from the cloud environment, so real-model
  behavior is unverified until run locally.

## Approaches considered

1. **Image to planner only** (the first idea). Cheapest. Rejected: the generator then sees only a text plan
   and can't reproduce layout or on-screen text, which the owner wants followed closely.
2. **Image to planner and generator** (picked). One extra image per generator call (roughly 1–2k input
   tokens with Claude at the size we send). Gives the generator layout and copy.
3. **Two-step: a vision model describes the image as text, then the text pipeline runs unchanged.**
   Works with non-vision generators, but loses detail in the description and adds a call. Rejected for now.

## Design

### Provider layer (`lib/providers`)

- `ChatMessage` gains an optional `images?: ChatImage[]`, with
  `ChatImage = { mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string /* base64, no prefix */ }`.
  `content` stays a string, so existing callers and `completeJson` are untouched. (Claude's call: smaller
  change than turning `content` into a parts array.)
- `anthropic`: a message with images becomes content blocks: one `image` block (`source.type: "base64"`) per
  image, then the text block.
- `openai-compat`: a user message with images becomes `content: [{ type: "image_url", image_url: { url:
  "data:<type>;base64,<data>" } }, ..., { type: "text", text }]`.
- `openai-compat` falls back from `json_schema` to the JSON-only prompt on any 400. An image request that
  fails with 400 must not permanently switch the adapter off `json_schema`: only flip `nativeSchema` when the
  retry without it succeeds. (Builder may choose another fix with the same effect.)
- Contract tests (mocked HTTP) cover the request shape for both adapters, with and without images.

### Pipeline (`lib/generate`)

- `generate(request, deps, image?)` and `revise(..., image?)`: the image is attached to the first user
  message of the planner call and of the generator call.
- Prompt text added when an image is present (planner and generator): rebuild the UI shown in the image;
  follow its layout, structure, hierarchy and visible text; build it only from the listed components and
  tokens; map its colors to the nearest tokens; where it conflicts with a guideline, follow the guideline;
  replace photos and logos with placeholders built from library components.
- With no user text, the request is "Rebuild the UI in the attached image." Search hints use whatever text
  exists (they add little for image-only requests; that's acceptable).
- The guideline review call does not get the image.

### API (`POST /api/generate`)

- Body gains `image?: { mediaType, data }`. `data` is base64, at most ~5 MB of characters; `mediaType` from
  the enum above. `prompt` may be empty when `image` is present, otherwise the 3-character minimum stays.
- If a provider call fails and the request had an image, the error event says the model couldn't read the
  image and to pick a vision-capable provider, followed by the provider's message. (We can't reliably tell a
  "no vision" error from others, so the hint is added to any failure of an image request; Claude's call.)
- Images are never logged; the existing logging prints only error messages.

### Studio (`components/studio.tsx`)

- "Attach image" button (file input, `accept="image/png,image/jpeg,image/webp,image/gif"`), paste of an image
  into the request box, and drop onto the request box. Keyboard accessible, with a visible thumbnail, alt
  text "Attached image", and a "Remove image" button.
- Before sending, the browser draws the image to a canvas, scales the long edge down to at most 1568 px, and
  re-encodes as JPEG (PNG stays PNG if it is already small). Files over 20 MB are refused before reading.
- The image belongs to the current UI: it is sent with the first request and every revision, and cleared by
  "New". The chat history shows a small thumbnail on the first turn. Attaching is only offered before the
  first request (the library selector already works this way).
- Generate is enabled when there's an image or at least 3 characters of text.

### Docs and tests

- README: how image input works, which models can read images (all current Claude models; with
  openai-compat it depends on the model, e.g. `llava` or `qwen2.5vl` on Ollama), size limits, privacy.
- Unit tests: adapter request shapes, `nativeSchema` not flipped by an image failure, API validation
  (image-only accepted, bad type or size rejected), pipeline passes the image to planner, generator and
  revise, prompt text with and without image, the error hint.
- One Playwright check that attaching shows a thumbnail and enables Generate (no model call).

## Left to the builder

- Exact prompt wording; module layout of the browser resize helper; how the e2e test feeds a file.

## Unverified until run locally

- Real vision quality and token cost with Claude; behavior of a local vision model through openai-compat;
  how well screenshots map to components in practice.
