import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// pnpm demo:record: records the studio flow against the fake model server into test-results/ (video),
// then scripts/demo-gif.sh turns it into docs/demo.gif for the README.
// DEMO_URL=http://127.0.0.1:3000 pnpm demo:record records an app you already run with your real .env instead.
const live = process.env.DEMO_URL;

export default defineConfig({
  ...base,
  testDir: "tests/demo",
  timeout: live ? 600_000 : 120_000,
  ...(live && { webServer: undefined }),
  use: {
    ...base.use,
    ...(live && { baseURL: live }),
    viewport: { width: 1440, height: 860 },
    video: { mode: "on", size: { width: 1440, height: 860 } },
  },
});
