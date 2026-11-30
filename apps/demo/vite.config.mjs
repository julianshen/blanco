import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  server: {
    proxy: {
      "/api/v1": {
        target:
          loadEnv(mode, import.meta.dirname, "BLANCO_").BLANCO_SHARED_SERVER ??
          "http://127.0.0.1:8787",
        ws: true,
      },
    },
  },
  plugins: [
    VitePWA({
      strategies: "generateSW",
      registerType: "prompt",
      injectRegister: null,
      manifest: false,
      workbox: {
        globPatterns: ["**/*"],
        inlineWorkboxRuntime: true,
        skipWaiting: false,
        clientsClaim: true,
      },
    }),
  ],
}));
