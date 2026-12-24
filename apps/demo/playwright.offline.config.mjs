export default {
  globalSetup: "./e2e/shared-server-postgres-setup.test.ts",
  testDir: "./e2e",
  testMatch: ["**/offline.test.ts", "**/photo-reload.test.ts", "**/ui-font-offline.test.ts"],
  use: { baseURL: "http://127.0.0.1:4174" },
  webServer: {
    command:
      "npm run build -- --mode e2e && vite preview --host 127.0.0.1 --port 4174 --strictPort",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
  },
};
