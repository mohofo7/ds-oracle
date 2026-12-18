# Image Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Attach a screenshot or mockup in the studio and get that screen rebuilt with the selected library's components, through the existing plan → generate → validate → repair pipeline.

**Architecture:** `ChatMessage` gets optional `images`; each chat adapter maps them to its API's image parts. The pipeline attaches the image to the planner and generator user messages (also in `revise`). The API route accepts an optional base64 image and adds a "pick a vision model" hint to failures of image requests. The studio shrinks the image in the browser and sends it with every turn of the current UI.

**Tech Stack:** Next.js App Router, TypeScript strict, zod, @anthropic-ai/sdk, openai SDK, Vitest + msw, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-image-input-design.md`

## Global Constraints

- Image media types: `image/png`, `image/jpeg`, `image/webp`, `image/gif`. One image per request.
- API: `image.data` is base64 without a `data:` prefix, at most 5_000_000 characters.
- Browser: refuse files over 20 MB before reading; scale the long edge to at most 1568 px.
- Default request text when the user typed none: `Rebuild the UI in the attached image.`
- Error hint text: `The model <provider id> couldn't read the image. Pick a provider with a vision model. (<provider message>)`
- Images are never logged or stored on the server. Keys never reach the browser.
- Image decides what and where (layout, structure, hierarchy, visible text); the design system decides the look (components, tokens); guidelines win on conflict. No raw colors from the image; photos and logos become placeholders.
- The guideline review call never gets the image.
- Vitest for each non-trivial module; README updated.

## Review Focus

- An image request to openai-compat that the server rejects with 400 must not leave the adapter permanently on the JSON-only fallback for later text requests → Task 1 test.
- Image-only request (empty prompt) must pass validation; text-only request under 3 chars without image must still fail → Task 3 test.
- A non-image error class (e.g. config error) on a text request must keep its original message, no vision hint → Task 3 test.
- Follow-up and repair turns must still carry the image (otherwise "closer to the screenshot" silently loses it) → Task 2 test (revise) and Task 4 e2e (request body of the second call).
- "New" must clear the image so the next UI isn't built from an old screenshot → Task 4 e2e.

---

### Task 1: Images in the provider layer

**Files:**
- Modify: `lib/providers/types.ts`, `lib/providers/chat/anthropic.ts`, `lib/providers/chat/openai-compat.ts`
- Test: `tests/contract/chat.contract.test.ts` (and `tests/contract/mock-http.ts` only if the script needs to fail one request with 400)

**Interfaces:**
- Produces:
  ```ts
  export type ImageMediaType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  export interface ChatImage { mediaType: ImageMediaType; data: string /* base64, no prefix */ }
  export type ChatMessage = { role: "user" | "assistant"; content: string; images?: ChatImage[] };
  ```

- [ ] **Step 1: Write failing tests** in the contract suite:
  - `anthropic: a message with images sends image blocks before the text` — `complete({ messages: [{ role: "user", content: "hi", images: [{ mediaType: "image/png", data: "AAAA" }] }], maxTokens: 50 })`; expect `seen[0].body.messages[0].content` toEqual `[{ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } }, { type: "text", text: "hi" }]`.
  - `openai-compat: a message with images sends image_url parts before the text` — expect content toEqual `[{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }, { type: "text", text: "hi" }]`.
  - both adapters: a message without images still sends `content: "hi"` as a string.
  - `openai-compat: a 400 on an image request does not switch later requests off json_schema` — script the server to answer 400 to every request containing `image_url`; a `jsonSchema` image request rejects; a following `jsonSchema` text request's body still has `response_format.type === "json_schema"`.
- [ ] **Step 2:** `pnpm vitest run tests/contract/chat.contract.test.ts` — new tests FAIL.
- [ ] **Step 3:** Add the types. In each adapter map `req.messages` through a small local `toApi(m)` that returns the string content when `images` is empty, else the parts array above. In `openai-compat` `withFallback`, set `nativeSchema = false` only after the fallback call succeeds.
- [ ] **Step 4:** Run the file — PASS. `pnpm typecheck` — clean.
- [ ] **Step 5:** Commit `Providers: send images to anthropic and openai-compat`.

### Task 2: Image through the pipeline and prompts

**Files:**
- Create: `lib/generate/image.ts`
- Modify: `lib/generate/pipeline.ts`, `lib/generate/prompts.ts`
- Test: `lib/generate/pipeline.test.ts`, `lib/generate/prompts.test.ts`, `lib/generate/image.test.ts`

**Interfaces:**
- Consumes: `ChatImage`, `ImageMediaType` (Task 1).
- Produces (in `lib/generate/image.ts`):
  ```ts
  export const IMAGE_TYPES: readonly ImageMediaType[];           // the four types
  export const MAX_IMAGE_CHARS = 5_000_000;
  export const ImageSchema: z.ZodType<ChatImage>;                // { mediaType: z.enum(IMAGE_TYPES), data: base64 string 1..MAX_IMAGE_CHARS }
  export const IMAGE_ONLY_REQUEST = "Rebuild the UI in the attached image.";
  export function imageErrorMessage(providerId: string, message: string): string; // the Global Constraints text
  ```
- Produces (pipeline): `generate(request: string, deps: GenerateDeps, image?: ChatImage)` and `revise(request, plan, code, feedback, deps, image?: ChatImage)`.
- Produces (prompts): `plannerUser(request, hints, hasImage = false)` and `generatorUser(request, plan, hasImage = false)` append an image instruction when `hasImage`.

- [ ] **Step 1: Write failing tests:**
  - `image.test.ts`: `ImageSchema` accepts `{ mediaType: "image/jpeg", data: "QUJD" }`; rejects `image/svg+xml`, a `data:` prefixed string, and data of `MAX_IMAGE_CHARS + 1` chars. `imageErrorMessage("openai-compat:llama3.1", "400 bad")` equals `"The model openai-compat:llama3.1 couldn't read the image. Pick a provider with a vision model. (400 bad)"`.
  - `pipeline.test.ts`: `generate with an image sends it to the planner and the generator` — `seen[0].messages[0].images` and `seen[1].messages[0].images` equal `[img]`; without an image both are `undefined`. `revise with an image sends it on the first user message only` — `seen[0].messages[0].images` equals `[img]`, `messages[2].images` undefined.
  - `prompts.test.ts`: `plannerUser("x", [], true)` and `generatorUser(..., true)` contain `attached image` and `nearest tokens`; with `false` neither contains `image`.
- [ ] **Step 2:** Run the three files — FAIL.
- [ ] **Step 3:** Implement. Image instruction wording (builder may polish, keep the meaning): rebuild the UI shown in the attached image; follow its layout, structure, hierarchy and visible text; build it only from the listed components; map its colors to the nearest tokens, never raw values; where it conflicts with a guideline, follow the guideline; replace photos and logos with placeholders built from library components.
- [ ] **Step 4:** Run the files — PASS; `pnpm test` — all pass.
- [ ] **Step 5:** Commit `Pipeline: planner and generator see the attached image`.

### Task 3: API accepts an image

**Files:**
- Modify: `app/api/generate/route.ts`
- Test: `app/api/generate/route.test.ts` (new; call `POST` with a `Request`, mock `@/lib/providers` `getChatProvider`, `@/lib/server/library`, `@/lib/server/guidelines` with `vi.mock`, and `checkAccess` to return null)

**Interfaces:**
- Consumes: `ImageSchema`, `IMAGE_ONLY_REQUEST`, `imageErrorMessage` (Task 2); `generate`/`revise` image params (Task 2).
- Produces: body field `image?: { mediaType, data }`; `prompt` becomes `z.string().trim().max(2000)` with a refine: at least 3 chars unless `image` is present.

- [ ] **Step 1: Write failing tests:**
  - `image-only request streams plan and code` — body `{ prompt: "", image }` → 200; fake chat saw `images` on its first request and the request text `IMAGE_ONLY_REQUEST`.
  - `short prompt without image is rejected` — `{ prompt: "ab" }` → 400.
  - `bad image type is rejected` — `image.mediaType: "image/svg+xml"` → 400.
  - `revise sends the image` — body with `revise` and `image` → fake chat's first message has `images`.
  - `a failed image request adds the vision hint` — fake `complete` throws `new Error("400 bad")`, id `fake:m`; last NDJSON line is `{ type: "error", message: imageErrorMessage("fake:m", "400 bad") }`.
  - `a failed text request keeps the plain message` — same failure without image → message `"400 bad"`.
  - `the image is not logged` — spy `console.error`; after the failed image request, no call argument contains the image data.
- [ ] **Step 2:** `pnpm vitest run app/api/generate/route.test.ts` — FAIL.
- [ ] **Step 3:** Implement: parse `image`; `const text = prompt || IMAGE_ONLY_REQUEST`; pass `image` to `generate`/`revise` (not to review); in the stream catch, wrap the message with `imageErrorMessage(deps.chat.id, msg)` when `image` is set. Update the 400 help string to mention `image?`.
- [ ] **Step 4:** Run the file — PASS; `pnpm test`, `pnpm typecheck`, `pnpm lint` — clean.
- [ ] **Step 5:** Commit `API: accept an image with the request`.

### Task 4: Studio attach, resize, send; README

**Files:**
- Create: `lib/client/image.ts`, `lib/client/image.test.ts`
- Modify: `components/studio.tsx`, `tests/e2e/studio.spec.ts`, `README.md`

**Interfaces:**
- Consumes: `ChatImage`, `IMAGE_TYPES` (Tasks 1–2).
- Produces (in `lib/client/image.ts`):
  ```ts
  export const MAX_FILE_BYTES = 20 * 1024 * 1024;
  export const MAX_EDGE = 1568;
  export function fitSize(w: number, h: number, max = MAX_EDGE): { width: number; height: number }; // keeps aspect ratio, never upscales, rounds
  export async function prepareImage(file: File): Promise<ChatImage>;  // throws Error with a user-facing message for wrong type or > MAX_FILE_BYTES
  ```

- [ ] **Step 1: Write failing tests** (`image.test.ts`, pure parts only): `fitSize(3136, 1000)` → `{ width: 1568, height: 500 }`; `fitSize(800, 600)` → unchanged; `fitSize(1000, 4000)` → `{ width: 392, height: 1568 }`. `prepareImage` of a `File` with type `image/svg+xml` rejects with a message containing `PNG, JPEG, WebP or GIF`; of a 21 MB `File` rejects with a message containing `20 MB`.
- [ ] **Step 2:** Run — FAIL.
- [ ] **Step 3:** Implement `prepareImage` with `createImageBitmap` + `OffscreenCanvas` (or a `<canvas>`), re-encoding as `image/jpeg` quality 0.9, except keep the original bytes when the file is already ≤ 1568 px and ≤ 1 MB (keeps PNG crisp).
- [ ] **Step 4:** Studio:
  - State `image: { img: ChatImage; url: string } | null`, where `url` is an object URL for the thumbnail (revoke on remove/New).
  - Before the first request only: an "Attach image" button (hidden file input, `accept` = the four types), paste of an image file into the request textarea, drop onto the request textarea. Errors from `prepareImage` go to the existing error area.
  - Thumbnail with `alt="Attached image"` and a `Remove image` button (focus ring like the others).
  - Generate enabled when `image` or `input.trim().length >= 3`; `send()` uses the same rule.
  - Send `image: image?.img` with the first call and every revise call (including repair rounds); never with review calls.
  - First chat turn shows the thumbnail; `reset()` (New) clears the image.
- [ ] **Step 5: e2e** in `studio.spec.ts` (mock model, no vision check needed): `image: attach shows a thumbnail, image-only request generates, follow-ups resend it, New clears it` — set a small PNG fixture via `setInputFiles` on the file input; expect `img[alt="Attached image"]` visible and Generate enabled with empty text; capture `/api/generate` request bodies with `page.on("request")`; after generation send a follow-up and assert both bodies have `image.mediaType`; click New and expect no thumbnail.
- [ ] **Step 6:** README: an "Image input" section — what it does, how closely it follows the image vs. the design system, vision-capable models (all current Claude models; openai-compat depends on the model, e.g. `llava` or `qwen2.5vl` on Ollama), the error you get otherwise, size limits, images not stored or logged. Add `image?` to the API description if the README lists the body.
- [ ] **Step 7:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm test:e2e` — all pass.
- [ ] **Step 8:** Commit `Studio: attach an image; README`.
