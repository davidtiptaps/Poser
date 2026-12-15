import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { cpSync } from "node:fs";
cpSync("node_modules/@mediapipe/tasks-vision/wasm", "public/wasm", {
  recursive: true,
});
export default defineConfig({
  plugins: [
    VitePWA({
      registerType: "prompt",
      manifest: {
        name: "Poser",
        short_name: "Poser",
        id: "/",
        start_url: "/",
        display: "standalone",
        orientation: "any",
        theme_color: "#000000",
        background_color: "#000000",
        icons: [192, 512, 512].map((n, i) => ({
          src: "/" + n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
          purpose: i === 2 ? "maskable" : "any",
        })),
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 16000000,
        globPatterns: ["**/*.{html,js,css,png,wasm,tflite,txt}"],
      },
    }),
  ],
});
