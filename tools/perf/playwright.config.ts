import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const demoDirectory = fileURLToPath(new URL("../../apps/demo", import.meta.url));
const baseURL = "http://127.0.0.1:4273";

const config = defineConfig({
  globalSetup: "../../apps/demo/e2e/shared-server-postgres-setup.test.ts",
  testDir: ".",
  testMatch: "**/*.perf.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 1_200_000,
  reporter: "list",
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run dev -- --mode e2e --port 4273 --strictPort",
    url: baseURL,
    cwd: demoDirectory,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

export { config as default };
