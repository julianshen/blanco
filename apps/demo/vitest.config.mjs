export default {
  test: {
    name: "demo",
    testTimeout: 15_000,
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/vitest-setup.config.ts"],
  },
};
