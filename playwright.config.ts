import { defineConfig } from "@playwright/test";

// End-to-end tests: prompt, repair loop, sandboxed preview, click-to-edit. Models are faked by tests/e2e/mock-llm.mjs.
const mock = "http://127.0.0.1:4011/v1";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  use: { baseURL: "http://127.0.0.1:3200", trace: "off" },
  webServer: [
    { command: "node tests/e2e/mock-llm.mjs 4011", url: `${mock}/models`, reuseExistingServer: true, ignoreHTTPSErrors: true },
    {
      command: "pnpm dev --port 3200 --hostname 127.0.0.1",
      url: "http://127.0.0.1:3200/search",
      timeout: 180_000,
      reuseExistingServer: true,
      env: {
        CHAT_PROVIDER: "openai-compat", CHAT_MODEL: "mock", CHAT_BASE_URL: mock,
        EMBED_PROVIDER: "openai-compat", EMBED_MODEL: "mock", EMBED_BASE_URL: mock,
        CHAT_2_PROVIDER: "openai-compat", CHAT_2_MODEL: "mock2", CHAT_2_BASE_URL: mock,
        ACCESS_CODE: "e2e-code",
        RATE_LIMIT_PER_10_MIN: "1000", // the whole suite runs as one client
        GALLERY_PATH: "tests/e2e/gallery.fixture.json",
        NO_PROXY: "127.0.0.1,localhost",
      },
    },
  ],
});
