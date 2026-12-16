import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// pnpm demo:record: records the studio flow against the fake model server into test-results/ (video),
// then scripts/demo-gif.sh turns it into docs/demo.gif for the README.
export default defineConfig({
  ...base,
  testDir: "tests/demo",
  timeout: 120_000,
  use: { ...base.use, viewport: { width: 1440, height: 860 }, video: { mode: "on", size: { width: 1440, height: 860 } } },
});
