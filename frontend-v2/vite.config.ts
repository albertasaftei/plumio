import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import solid from "@solidjs/vite-plugin";
import { fileRoutes } from "filesystem-routing/vite";
import UnoCSS from "unocss/vite";

export default defineConfig(({ mode }) => ({
  publicDir: "../frontend/public",
  resolve: {
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  ssr: {
    noExternal: [
      "@atlaskit/pragmatic-drag-and-drop",
      "@atlaskit/pragmatic-drag-and-drop-hitbox",
    ],
  },
  plugins: [
    UnoCSS(),
    solid({
      start: mode === "ssr" ? { nodeServer: true } : true,
      ssr: mode === "ssr",
      extensions: [".jsx", ".tsx"],
      diagnostics: true,
    }),
    fileRoutes({ types: true }),
  ],
  build: {
    target: "esnext",
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts"],
    resolve: { conditions: ["browser", "development"] },
  },
}));
