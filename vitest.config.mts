import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  test: {
    environment: "node",
    passWithNoTests: true,
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", "vendor/**", ".next/**"],
  },
});
