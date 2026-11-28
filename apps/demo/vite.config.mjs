import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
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
});
