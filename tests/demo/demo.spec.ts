import { expect, test } from "@playwright/test";

// Not a test: a paced walkthrough for the README GIF (pnpm demo:record).
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("studio walkthrough", async ({ page }) => {
  await page.goto("/studio");
  await page.getByLabel("Access code").fill("e2e-code");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }); // Next's dev badge
  await pause(800);
  const prompt = page.getByLabel("Describe the UI");
  await prompt.fill("");
  await prompt.pressSequentially("A profile card with a name field and a save button", { delay: 25 });
  await page.getByRole("button", { name: "Generate" }).click();
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(chat).toContainText("No problems found.", { timeout: 60_000 });
  await pause(2000);

  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await chat.getByRole("button", { name: "Pick elements" }).click();
  await frame.getByRole("button", { name: "Save" }).hover();
  await pause(800);
  await frame.getByRole("button", { name: "Save" }).click();
  await pause(800);
  await page.getByLabel("Ask for a change").pressSequentially("Rename it to Update", { delay: 30 });
  await page.getByRole("button", { name: "Send" }).click();
  await expect(frame.getByRole("button", { name: "Update" })).toBeVisible({ timeout: 60_000 });
  await pause(1500);

  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Light" }).click();
  await pause(1200);
  await page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Mobile" }).click();
  await pause(1500);
  await page.getByRole("button", { name: "Restore version 1" }).click();
  await pause(1500);
});
