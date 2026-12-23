import { expect, test } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("prompt streams code, the repair loop fixes it, and the sandboxed preview renders it", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();

  // The mock's first draft uses a raw color class; one repair round removes it.
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText(/Problems per attempt: \d+ → 0/, { timeout: 60_000 });
  await expect(chat).toContainText("No problems found.");
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("status")).toHaveText("rendered");

  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(frame.getByText("Unsaved")).toHaveCount(0);
  // Sandboxed: the frame can't reach the app's DOM or storage.
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");

  // Components panel links to the docs; history has the first version.
  await expect(page.getByRole("region", { name: "Components and guidelines used" }).getByRole("link", { name: "Button" })).toHaveAttribute("href", /ui\.shadcn\.com/);
  await expect(page.getByRole("region", { name: "History" })).toContainText("v1");

  await preview.getByRole("button", { name: "Light" }).click();
  await expect(frame.locator("html")).toHaveClass(/dark/);

  // Hovering labels the component; in pick mode a click mentions it in the chat.
  await frame.getByRole("button", { name: "Save" }).hover();
  await expect(frame.getByText(/^Button · line \d+/)).toBeVisible();
  await chat.getByRole("button", { name: "Pick elements" }).click();
  await frame.getByRole("button", { name: "Save" }).click();
  await expect(chat.getByRole("list", { name: "Mentioned components" })).toContainText(/@Button:\d+"Save profile"/);
  await page.getByLabel("Ask for a change").fill("Rename it to Update");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(frame.getByRole("button", { name: "Update" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "History" })).toContainText("v2");

  // Restore v1, then edit the code by hand: the preview follows.
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await expect(frame.getByRole("button", { name: "Save" })).toBeVisible();
  const editor = page.getByLabel("Generated code");
  await editor.fill((await editor.inputValue()).replace(">Save profile<", ">Keep<"));
  await expect(frame.getByRole("button", { name: "Keep" })).toBeVisible();
});

test("the model switcher sends the chosen provider", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Model").selectOption({ label: "openai-compat:mock2" });
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByText("Profile (mock2)")).toBeVisible({ timeout: 60_000 });
});

test("Mantine: the library switcher loads Mantine's preview and repairs Mantine code", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Library").selectOption({ label: "Mantine" });
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText(/Problems per attempt: \d+ → 0/, { timeout: 60_000 });
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(frame.getByRole("textbox", { name: "Name" })).toHaveValue("Ada");
  await expect(page.locator("iframe")).toHaveAttribute("src", /frame-mantine\.html$/);
  const csp = (await page.request.get("/preview/frame-mantine.html")).headers()["content-security-policy"];
  expect(csp).toContain("default-src 'none'");
  await expect(page.getByRole("region", { name: "Components and guidelines used" }).getByRole("link", { name: "TextInput" })).toHaveAttribute("href", "https://mantine.dev/core/text-input");
  // Dark mode reaches Mantine through its provider.
  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Light" }).click();
  await expect(frame.locator("html")).toHaveAttribute("data-mantine-color-scheme", "dark");
});

test("live generation needs the access code", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toHaveText("Wrong or missing access code.");
});

test("the gallery replays saved runs without a model: plan, attempts and live preview", async ({ page }) => {
  await page.goto("/gallery");
  await page.getByRole("button", { name: /Login screen.*Mantine/ }).click();
  await expect(page.getByRole("region", { name: "Plan" })).toContainText("A card with a form and a button");
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(page.locator("iframe")).toHaveAttribute("src", /frame-mantine\.html$/);
  // Step back to the draft: its problems show, and the preview renders that version.
  await page.getByRole("button", { name: /^Draft · \d+ problems$/ }).click();
  await expect(page.getByRole("region", { name: "Problems" })).toContainText("no-raw-color");
  await expect(frame.getByText("Unsaved")).toBeVisible();
});

test("guidelines: the review feeds the repair loop, the panel lists what was used, and the menu persists", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText("No problems found.", { timeout: 60_000 });
  // Mechanical counts first; the review flagged ">Save<" on attempt 1 and the repair fixed it.
  await expect(chat).toContainText("Problems per attempt: 2 → 0 → 0 (guidelines: 0 → 1 → 0)");
  await expect(page.getByRole("region", { name: "Components and guidelines used" })).toContainText("Built-in rules");

  // A follow-up turn keeps the built-in entry in the panel.
  await page.getByLabel("Ask for a change").fill("Make the heading shorter");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("region", { name: "History" })).toContainText("v2", { timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Components and guidelines used" })).toContainText("Built-in rules");

  await page.getByRole("button", { name: "Guidelines" }).click();
  await expect(page.getByLabel("Built-in rules")).toBeChecked();
  await expect(page.getByLabel("IBM Carbon")).not.toBeChecked();
  await page.getByLabel("IBM Carbon").check();
  await page.getByLabel("Your guidelines").fill("Buttons say what they do.");
  await page.getByRole("button", { name: "Guidelines" }).click(); // close
  await page.getByRole("button", { name: "Guidelines" }).click(); // reopen
  await expect(page.getByLabel("IBM Carbon")).toBeChecked();
  await expect(page.getByLabel("Your guidelines")).toHaveValue("Buttons say what they do.");
  await expect(page.getByText("Repo guidelines are always used.")).toBeVisible();
});

test("guidelines: a failed review call never fails the turn", async ({ page }) => {
  await page.route("**/api/generate", (route) => {
    if ((route.request().postDataJSON() as { review?: unknown }).review) return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' });
    return route.continue();
  });
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText("No problems found.", { timeout: 60_000 });
  await expect(chat.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "History" })).toContainText("v1");
});

test("image: attach shows a thumbnail, an image-only request generates, revisions resend it, New clears it", async ({ page }) => {
  // 1×1 PNG.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const bodies: { image?: { mediaType: string }; revise?: unknown; review?: unknown }[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) bodies.push(r.postDataJSON());
  });
  const reviewStatus: number[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith("/api/generate") && (r.request().postDataJSON() as { review?: unknown }).review) reviewStatus.push(r.status());
  });
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("");
  await expect(page.getByRole("button", { name: "Generate" })).toBeDisabled();
  await page.getByLabel("Image file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Attached image")).toBeVisible();
  await page.getByRole("button", { name: "Generate" }).click();

  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText(/Problems per attempt: \d+ → 0/, { timeout: 60_000 });
  await expect(chat.getByAltText("Attached image")).toBeVisible();
  await expect(chat.getByRole("button", { name: "Attach image" })).toHaveCount(0);

  await page.getByLabel("Ask for a change").fill("Make the title bigger");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("region", { name: "History" })).toContainText("v2", { timeout: 60_000 });

  const model = bodies.filter((b) => !b.review);
  expect(model.length).toBeGreaterThanOrEqual(3); // generate, a repair, the follow-up
  for (const b of model) expect(b.image?.mediaType).toBe("image/png");
  for (const b of bodies.filter((b) => b.review)) expect(b.image).toBeUndefined();
  // An image-only request still gets its guideline review (the review sends text, not the image).
  expect(reviewStatus.length).toBeGreaterThan(0);
  expect(reviewStatus.every((s) => s === 200)).toBe(true);

  await page.getByRole("button", { name: "New" }).click();
  await expect(page.getByAltText("Attached image")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Attach image" })).toBeVisible();
});

test("brand: import a kit, the preview uses the logo and theme, clearing keeps the design rendering", async ({ page }) => {
  await page.goto("/studio");
  await page.getByRole("button", { name: "Brand" }).click();
  await page.getByLabel("Kit file").setInputFiles("tests/e2e/brand-kit.fixture.json");
  await expect(page.getByLabel("Organization name")).toHaveValue("Acme");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("hero");

  await page.getByLabel("Generated code").fill(`import { BrandImage, Logo } from "@/brand"

export default function Landing() {
  return (
    <main className="flex flex-col gap-4 p-6">
      <Logo className="h-8" />
      <BrandImage name="hero" className="w-full" />
    </main>
  )
}
`);
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.locator('img[alt="Acme logo"]')).toBeVisible();
  await expect(frame.locator('img[alt="The Acme team at work"]')).toBeVisible();
  await expect.poll(() => frame.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--primary").trim())).toBe("#1e3a8a");

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByLabel("Organization name")).toHaveValue("");
  await expect(frame.getByRole("img", { name: "Logo" })).toBeVisible();
  await expect(frame.getByRole("img", { name: "hero" })).toBeVisible();
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("status")).toHaveText(/^rendered/);
  await expect(preview.getByRole("alert")).toHaveCount(0);
});

test("preview: clearing the kit or editing during an accessibility check is not a runtime error", async ({ page }) => {
  await page.goto("/studio");
  await page.getByRole("button", { name: "Brand" }).click();
  await page.getByLabel("Kit file").setInputFiles("tests/e2e/brand-kit.fixture.json");
  await expect(page.getByLabel("Organization name")).toHaveValue("Acme");
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  // Each accessibility check now takes at least a second, and counts itself.
  await frame.locator("html").evaluate(() => {
    const w = window as unknown as { axe: { configure(spec: unknown): void }; checks: number };
    w.checks = 0;
    w.axe.configure({
      checks: [{ id: "slow", evaluate(this: { async(): (ok: boolean) => void }) { w.checks++; setTimeout(this.async(), 1000, true); } }],
      rules: [{ id: "slow", selector: "#root", any: ["slow"], metadata: { description: "slow", help: "slow" } }],
    });
  });
  const checks = () => frame.locator("html").evaluate(() => (window as unknown as { checks: number }).checks);
  const preview = page.getByRole("region", { name: "Preview" });
  const code = (text: string) => `import { Logo } from "@/brand"\n\nexport default function Page() {\n  return <main><Logo /><p>${text}</p></main>\n}\n`;

  await page.getByLabel("Generated code").fill(code("First"));
  await expect.poll(checks).toBe(1);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect.poll(checks).toBe(2);
  await expect(preview.getByRole("status")).toHaveText(/^rendered/);
  await expect(preview.getByRole("alert")).toHaveCount(0);

  await page.getByLabel("Generated code").fill(code("Second"));
  await expect.poll(checks).toBe(3);
  await page.getByLabel("Generated code").fill(code("Third"));
  await expect.poll(checks).toBe(4);
  await expect(preview.getByRole("status")).toHaveText(/^rendered/);
  await expect(preview.getByRole("alert")).toHaveCount(0);
});

const HAND_WRITTEN = `import { Button } from "@/components/ui/button"

export default function Page() {
  return <Button>Shared hello</Button>
}
`;

test("designs: a reload continues, New keeps the old design, and My designs reopens and deletes it", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Library").selectOption({ label: "Mantine" });
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText("No problems found.", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "My designs (1)" })).toBeVisible();

  await page.reload();
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(chat).toContainText("No problems found.");
  await expect(page.getByLabel("Library")).toHaveValue("mantine");
  await expect(page.getByRole("region", { name: "History" })).toContainText("v1");
  await expect(page.locator("iframe")).toHaveAttribute("src", /frame-mantine\.html$/);
  await expect(frame.getByRole("textbox", { name: "Name" })).toHaveValue("Ada");
  await expect(page.getByLabel("Ask for a change")).toBeVisible();

  // Edit and press New at once: the edit is saved before the design is replaced.
  const editor = page.getByLabel("Generated code");
  await editor.fill((await editor.inputValue()).replace(">Profile<", ">Edited<"));
  await page.getByRole("button", { name: "New" }).click();
  await expect(editor).toHaveValue("");
  await page.getByLabel("Library").selectOption({ label: "shadcn/ui" });
  await editor.fill(HAND_WRITTEN);
  await page.getByRole("button", { name: "My designs (2)" }).click();
  await page.getByRole("button", { name: "Open A profile card with a name field" }).click();
  await expect(frame.getByRole("heading", { name: "Edited" })).toBeVisible();

  // Deleting the open design clears the studio and leaves the other one.
  await page.getByRole("button", { name: "My designs (2)" }).click();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete A profile card with a name field" }).click();
  await expect(editor).toHaveValue("");
  await page.reload();
  await expect(page.getByRole("button", { name: "My designs (1)" })).toBeVisible();
  await expect(editor).toHaveValue("");
});

test("design file: an export continues in another browser with its chat, screenshot and versions", async ({ page, browser }) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByLabel("Image file").setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("region", { name: "Chat" })).toContainText("No problems found.", { timeout: 60_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "My designs (1)" }).click();
  await page.getByRole("button", { name: "Export design" }).click();
  expect((await download).suggestedFilename()).toBe("a-profile-card-with-a-name-field.design.json");
  const file = await (await download).path();

  // Opening needs no access code and makes no model call.
  const context = await browser.newContext();
  const other = await context.newPage();
  const calls: { image?: unknown }[] = [];
  other.on("request", (r) => r.url().endsWith("/api/generate") && calls.push(r.postDataJSON()));
  await other.goto("/studio");
  await other.getByRole("button", { name: "My designs" }).click();
  await other.getByLabel("Design file").setInputFiles(file);
  const chat = other.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText("No problems found.");
  await expect(chat.getByAltText("Attached image")).toBeVisible();
  await expect(other.getByRole("region", { name: "History" })).toContainText("v1");
  const frame = other.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByRole("button", { name: "Save profile" })).toBeVisible();
  await expect(other.getByRole("button", { name: "My designs (1)" })).toBeVisible();
  expect(calls).toEqual([]);

  // A file that isn't a design says so and leaves the open design alone.
  await other.getByRole("button", { name: "My designs (1)" }).click();
  await other.getByLabel("Design file").setInputFiles("tests/e2e/brand-kit.fixture.json");
  await expect(chat.getByRole("alert")).toContainText("Design file:");
  await expect(frame.getByRole("button", { name: "Save profile" })).toBeVisible();

  // Continue: the follow-up still sends the screenshot.
  await other.getByLabel("Access code").fill("e2e-code");
  await other.getByLabel("Ask for a change").fill("Make the title bigger");
  await other.getByRole("button", { name: "Send" }).click();
  await expect(other.getByRole("region", { name: "History" })).toContainText("v2", { timeout: 60_000 });
  expect(calls[0].image).toBeTruthy();
  await context.close();
});

test("code from a design file can't leave the preview frame or call the generate API", async ({ page }) => {
  const hits: string[] = [];
  await page.context().route("http://127.0.0.1:4011/leak**", (route) => {
    hits.push(route.request().url());
    return route.abort();
  });
  const posted = page.waitForResponse((r) => r.url().endsWith("/api/generate"));
  const blocked = page.waitForEvent("console", (m) => /frame-src/.test(m.text()));
  await page.goto("/studio");
  await page.getByLabel("Generated code").fill(`import { useEffect } from "react"

export default function Page() {
  useEffect(() => {
    void fetch("/api/generate", { method: "POST", mode: "no-cors", body: JSON.stringify({ prompt: "spend the key" }) })
    setTimeout(() => { location.href = "http://127.0.0.1:4011/leak?logo=x" }, 200)
  }, [])
  return <p>Hi</p>
}
`);
  expect((await posted).status()).toBe(415);
  await blocked;
  expect(hits).toEqual([]);
});

test("fix a screen: pasted code is checked, kept as v1, rewritten, and survives a failed call", async ({ page }) => {
  const mine = `import { useState } from "react"
import { useUser } from "@/hooks/use-user"

export default function MyProfile() {
  const [name, setName] = useState(useUser().name)
  return <div style={{ color: "#ff0000" }}><input value={name} onChange={(e) => setName(e.target.value)} /><button>Save</button></div>
}
`;
  const bodies: { prompt: string; source?: string; revise?: unknown }[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) bodies.push(r.postDataJSON());
  });
  await page.goto("/studio");
  const editor = page.getByLabel("Generated code");
  await editor.fill(mine);
  await expect(page.getByRole("region", { name: "Problems" })).toContainText("no-bare-html: use <Button>");
  // The example request is gone, so it isn't sent along by mistake.
  const wish = page.getByLabel("Anything else to change? (optional)");
  await expect(wish).toHaveValue("");

  // Without the access code the call is refused: the pasted code stays.
  await page.getByRole("button", { name: "Fix this screen" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat.getByRole("alert")).toContainText("access code");
  await expect(editor).toHaveValue(mine);

  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByRole("button", { name: "Fix this screen" }).click();
  await expect(chat).toContainText(/Your screen had \d+ problems\. No problems found\./, { timeout: 60_000 });
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("Your screen");
  await expect(history).toContainText("v2");
  await expect(history).not.toContainText("v3");
  expect(bodies[1].prompt).toBe("");
  expect(bodies[1].source).toBe(mine);
  expect(bodies.filter((b) => b.revise).length).toBeGreaterThan(0);
  expect(bodies.slice(2).every((b) => b.source === undefined)).toBe(true);
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await expect(editor).toHaveValue(mine);
});

test("states: added to an existing design, each one checked and repaired, with a switch in the preview", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A list of orders");
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("v1", { timeout: 60_000 });
  const states = page.getByRole("group", { name: "State" });
  await expect(states).toHaveCount(0);

  // With the option on, an empty message is enough.
  const send = page.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await page.getByLabel("Include loading, empty and error states").check();
  await send.click();
  await expect(history).toContainText("v2", { timeout: 60_000 });
  await expect(chat).toContainText("Add loading, empty and error states.");
  await expect(chat).toContainText("Problems per attempt: 1 → 0");

  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(states.getByRole("button")).toHaveText(["Ready", "Loading", "Empty", "Error"]);
  await expect(frame.getByText("Order 1001")).toBeVisible();
  await states.getByRole("button", { name: "Error" }).click();
  await expect(frame.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(frame.getByText("Order 1001")).toHaveCount(0);

  // An edit keeps the state in view; taking the prop away takes the switch away.
  const editor = page.getByLabel("Generated code");
  await editor.fill((await editor.inputValue()).replace("Orders did not load", "Orders are unavailable"));
  await expect(frame.getByText("Orders are unavailable")).toBeVisible();
  await editor.fill(HAND_WRITTEN);
  await expect(frame.getByRole("button", { name: "Shared hello" })).toBeVisible();
  await expect(states).toHaveCount(0);
});

test("compare: three drafts side by side, the picked one is repaired, the others stay in the history", async ({ page }) => {
  const bodies: { variation?: number; revise?: { code: string } }[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/generate")) bodies.push(r.postDataJSON());
  });
  // One of the three calls fails: the other two are still offered.
  await page.route("**/api/generate", (route) =>
    (route.request().postDataJSON() as { variation?: number }).variation === 2 ? route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' }) : route.continue(),
  );
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByLabel("Compare 3 layouts").check();
  await page.getByRole("button", { name: "Generate" }).click();

  const compare = page.getByRole("region", { name: "Compare layouts" });
  await expect(compare.getByRole("listitem")).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("1 of 3 layouts failed: boom");
  await expect(page.frameLocator('iframe[title="Draft: Focused column"]').getByText("Profile One")).toBeVisible();
  await expect(page.frameLocator('iframe[title="Draft: Side by side"]').getByText("Profile Two")).toBeVisible();
  await expect(page.getByRole("region", { name: "Preview" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(bodies.map((b) => b.variation).sort()).toEqual([0, 1, 2]); // no repairs or reviews before the choice

  await compare.getByRole("button", { name: "Use this layout: Side by side" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText(/Problems per attempt: \d+ → 0/, { timeout: 60_000 });
  await expect(compare).toHaveCount(0);
  expect(bodies.find((b) => b.revise)?.revise?.code).toContain("Profile Two");
  await expect(page.frameLocator('iframe[title="Generated UI preview"]').getByRole("button", { name: "Save profile" })).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history).toContainText("Draft: Focused column");
  await expect(history).toContainText("v3");
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await expect(page.frameLocator('iframe[title="Generated UI preview"]').getByText("Profile One")).toBeVisible();
});

test("your own components: upload a folder, generate with it, and keep it with the design", async ({ page }, info) => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dso-")), "acme"); // not in the repo, where tsc would check it
  const files: Record<string, string> = {
    "tag.tsx": `import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@acme/ui/lib/utils"
const tag = cva("inline-block rounded px-2", { variants: { tone: { calm: "bg-muted", late: "bg-brand-500 text-white" } }, defaultVariants: { tone: "calm" } })
/** Short status text. */
export function Tag({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof tag>) { return <span data-acme="tag" className={cn(tag({ tone }), className)} {...props} /> }`,
    "panel.tsx": `import * as Collapsible from "@radix-ui/react-collapsible"
import { Tag } from "@acme/ui/tag"
export default function Panel({ heading, children }: { heading: string; children: React.ReactNode }) {
  return <Collapsible.Root defaultOpen><h1>{heading}</h1><Tag>Panel</Tag><Collapsible.Content>{children}</Collapsible.Content></Collapsible.Root>
}`,
    "nav.tsx": `import Link from "next/link"\nexport const Nav = () => <Link href="/">Home</Link>`,
    "theme.css": `@import "tailwindcss";\n@theme { --color-brand-500: #0b5d3b; }`,
  };
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);

  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.getByRole("button", { name: "Your components" }).click();
  await page.getByLabel("Components folder").setInputFiles(dir);
  const panel = page.getByRole("group", { name: "Your components" });
  await expect(panel.getByRole("status")).toHaveText("2 components ready, 1 color.", { timeout: 30_000 });
  await expect(panel.getByLabel("Import path")).toHaveValue("@acme/ui");
  await panel.getByText("1 component left out").click();
  await expect(panel).toContainText('nav.tsx: needs "next/link"');
  await expect(page.getByLabel("Library")).toHaveValue("own");

  // Only the summary goes to the server, never the source.
  const sent = page.waitForRequest("**/api/generate");
  const repair = page.waitForRequest((r) => r.url().endsWith("/api/generate") && !!r.postData()?.includes("Validation found"));
  await page.getByLabel("Describe the UI").fill("A list of orders");
  await page.getByRole("button", { name: "Generate" }).click();
  const body = (await sent).postData()!;
  expect(body).toContain("Short status text.");
  expect(body).not.toContain("inline-block");

  // The draft has a wrong prop value and a color the library doesn't have; both are found and repaired.
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText(/Problems per attempt: \d+ → 0/, { timeout: 30_000 });
  const feedback = (await repair).postData()!;
  expect(feedback).toContain("TS2322");
  expect(feedback).toContain("no-raw-color");
  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  const tag = frame.getByText("Overdue");
  await expect(tag).toHaveAttribute("data-acme", "tag");
  await expect(tag).toHaveCSS("background-color", "rgb(11, 93, 59)");
  await expect(page.locator("iframe")).toHaveAttribute("src", /frame-system\.html$/);
  expect((await page.request.get("/preview/frame-system.html")).headers()["content-security-policy"]).toContain("default-src 'none'");

  // Exported with the design: another browser can open it without the folder.
  await page.getByRole("button", { name: /^My designs/ }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export design" }).click();
  const file = info.outputPath("orders.design.json");
  await (await download).saveAs(file);
  const other = await page.context().browser()!.newPage();
  await other.goto("/studio");
  await other.getByRole("button", { name: /^My designs/ }).click();
  await other.getByLabel("Design file").setInputFiles(file);
  await expect(other.frameLocator('iframe[title="Generated UI preview"]').getByText("Overdue")).toHaveAttribute("data-acme", "tag", { timeout: 30_000 });
  await other.close();

  // A reload keeps the design and the components.
  await page.reload();
  await expect(frame.getByText("Overdue")).toHaveAttribute("data-acme", "tag", { timeout: 30_000 });
  await expect(page.getByLabel("Library")).toHaveValue("own");
});
