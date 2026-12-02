import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const FONT_FAMILY_NAMES = [
  ["'Inter Variable'", "'Inter'"],
  ["'Noto Sans TC Variable'", "'Noto Sans TC'"],
];

const fontFamilyNames = {
  postcssPlugin: "demo-self-hosted-font-names",
  Declaration(declaration) {
    if (declaration.prop !== "font-family") return;
    declaration.value = FONT_FAMILY_NAMES.reduce(
      (value, [from, to]) => value.replaceAll(from, to),
      declaration.value,
    );
  },
};

export default defineConfig(({ mode }) => ({
  css: { postcss: { plugins: [fontFamilyNames] } },
  build: {
    assetsInlineLimit: (filePath) => (filePath.endsWith(".woff2") ? false : undefined),
  },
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
