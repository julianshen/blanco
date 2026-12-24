export default {
  globalSetup: "./e2e/shared-server-postgres-setup.test.ts",
  testDir: "./e2e",
  testIgnore: [
    "**/offline.test.ts",
    "**/photo-reload.test.ts",
    "**/ui-font-offline.test.ts",
    "**/shared-server*.test.ts",
    "**/shared-comments.test.ts",
    "**/shared-versions.test.ts",
    "**/shared-activity.test.ts",
  ],
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4173", viewport: { width: 1100, height: 760 } },
  webServer: {
    command: "npm run dev -- --mode e2e --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: false,
  },
};
