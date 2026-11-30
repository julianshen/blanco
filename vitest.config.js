import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 15_000,
    include: [
      "{packages,plugins,apps}/*/src/**/*.test.{ts,tsx}",
      "tools/**/*.test.js",
      "contracts-draft/*.test.ts",
    ],
  },
});
