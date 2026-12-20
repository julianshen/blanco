import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 15_000,
    projects: [
      {
        extends: true,
        test: {
          name: "demo",
          include: ["apps/demo/src/**/*.test.{ts,tsx}"],
          setupFiles: ["./apps/demo/src/vitest-setup.config.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          include: ["apps/server/src/**/*.test.{ts,tsx}"],
          globalSetup: ["./apps/server/src/testing/postgres-fixture.config.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "workspace",
          exclude: [...configDefaults.exclude, "apps/demo/**", "apps/server/**"],
          include: [
            "{packages,plugins,apps}/*/src/**/*.test.{ts,tsx}",
            "tools/**/*.test.js",
            "contracts-draft/*.test.ts",
          ],
        },
      },
    ],
  },
});
