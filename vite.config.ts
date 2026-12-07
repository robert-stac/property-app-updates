import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "/",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "ozer-logo.png",
        "ozer-icon-192.png",
        "ozer-icon-512.png",
        "vite.svg",
        "bca-letterhead.jpg",
        "fisk-logo.png",
        "fisk-watermark.png",
      ],
      manifest: {
        name: "Property Management System",
        short_name: "PropertyMgmt",
        description: "Multi-tenant Property & Portfolio Management System",
        theme_color: "#1d4ed8",
        icons: [
          {
            src: "ozer-icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "ozer-icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  build: {
    outDir: "dist",
    assetsDir: "assets",
    rollupOptions: {
      output: {
        manualChunks: {
          "firebase-core": ["firebase/app", "firebase/auth", "firebase/analytics"],
          "firebase-firestore": ["firebase/firestore"],
          vendor: ["react", "react-dom", "react-router-dom", "lucide-react"],
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
