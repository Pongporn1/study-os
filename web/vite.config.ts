import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiTarget = process.env.VITE_API_TARGET || "http://127.0.0.1:8787";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: false },
      "/mcp": { target: apiTarget, changeOrigin: false },
      "/health": { target: apiTarget, changeOrigin: false },
      "/login": { target: apiTarget, changeOrigin: false },
      "/logout": { target: apiTarget, changeOrigin: false },
      "/manifest.webmanifest": { target: apiTarget, changeOrigin: false },
      "/apple-touch-icon.png": { target: apiTarget, changeOrigin: false },
      "/icon-192.png": { target: apiTarget, changeOrigin: false },
      "/icon-512.png": { target: apiTarget, changeOrigin: false },
      "/favicon.ico": { target: apiTarget, changeOrigin: false },
      "/favicon.svg": { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
