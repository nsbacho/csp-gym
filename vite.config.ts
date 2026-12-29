import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  // Relative addresses let the app run from any folder.
  base: "./",
  plugins: [
    react(),
    VitePWA({
      // The preview is a page inside another one, which can't be installed or work offline.
      disable: mode === "preview",
      registerType: "autoUpdate",
      includeAssets: ["apple-touch-icon.png", "icon.svg"],
      workbox: { globPatterns: ["**/*.{js,css,html,woff2,png,svg}"], navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: "CSP Gym",
        short_name: "CSP Gym",
        description: "Practice for the AP Computer Science Principles exam.",
        display: "standalone",
        start_url: "./",
        scope: "./",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  test: { include: ["src/**/*.test.ts", "server/src/**/*.test.ts"] },
}));
