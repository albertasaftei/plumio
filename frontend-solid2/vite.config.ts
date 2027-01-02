import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import solid from "@solidjs/vite-plugin";
import UnoCSS from "unocss/vite";
import { defineConfig } from "vite";

const { dependencies } = createRequire(import.meta.url)("./package.json");
const workspace = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  if (mode === "offline") {
    return {
      publicDir: false,
      build: {
        outDir: "dist/client",
        emptyOutDir: false,
        rolldownOptions: { input: fileURLToPath(new URL("offline.html", import.meta.url)) },
      },
    };
  }
  const isStatic = mode === "desktop" || mode === "demo";
  return {
    publicDir: fileURLToPath(new URL("../frontend/public", import.meta.url)),
    build: isStatic ? { outDir: `dist/${mode}` } : undefined,
    define: {
      ...(mode === "demo" ? { "import.meta.env.VITE_DEMO_MODE": JSON.stringify("true") } : {}),
      "import.meta.env.VITE_OFFLINE_DOCUMENTS": JSON.stringify(String(mode === "production")),
    },
    server: { fs: { allow: [workspace] } },
    resolve: {
      alias: [
        { find: /^~\/lib\/editorEffects$/, replacement: fileURLToPath(new URL("./src/editorEffects.ts", import.meta.url)) },
        { find: /^~\/i18n$/, replacement: fileURLToPath(new URL("./src/i18n.tsx", import.meta.url)) },
        { find: "~", replacement: fileURLToPath(new URL("../frontend/src", import.meta.url)) },
      ],
      dedupe: Object.keys(dependencies),
    },
    ssr: { noExternal: [/^@atlaskit\/pragmatic-drag-and-drop/] },
    plugins: [
      UnoCSS({
        configFile: fileURLToPath(new URL("../frontend/uno.config.ts", import.meta.url)),
      }),
      isStatic ? solid() : solid({
        ssr: true,
        start: {
          middleware: "./src/middleware.ts",
          nodeServer: true,
        },
      }),
    ],
  };
});
