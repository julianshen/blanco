export default {
  globalSetup: "./shared-server-postgres-setup.test.ts",
  testDir: ".",
  testMatch: [
    "shared-server.test.ts",
    "shared-comments.test.ts",
    "shared-versions.test.ts",
    "shared-activity.test.ts",
  ],
  workers: 1,
  timeout: 45_000,
  use: { viewport: { width: 1100, height: 760 } },
};
