import { expect, test } from "@playwright/test";

test("prompt streams a plan and code, and the sandboxed preview renders it", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Describe the UI").fill("A profile card with a name field");
  await page.getByRole("button", { name: "Generate" }).click();

  await expect(page.getByRole("region", { name: "Plan" })).toContainText("card");
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("status")).toHaveText("rendered", { timeout: 60_000 });

  const frame = page.frameLocator('iframe[title="Generated UI preview"]');
  await expect(frame.getByRole("button", { name: "Save" })).toBeVisible();
  // Sandboxed: the frame can't reach the app's DOM or storage.
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "allow-scripts");

  await preview.getByRole("button", { name: "Light" }).click();
  await expect(frame.locator("html")).toHaveClass(/dark/);
});
