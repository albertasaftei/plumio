import { fileURLToPath } from "node:url";
import { generateSW } from "workbox-build";

const client = new URL("../dist/client/", import.meta.url);
const { warnings } = await generateSW({
  globDirectory: fileURLToPath(client),
  swDest: fileURLToPath(new URL("sw.js", client)),
  globPatterns: ["**/*.{js,css,svg,png,ico,woff,woff2,webmanifest}", "offline.html"],
  globIgnores: ["**/wardley-*.js"],
  maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  runtimeCaching: [
    {
      urlPattern: ({ request, url, sameOrigin }) =>
        sameOrigin && request.mode === "navigate" && !url.pathname.startsWith("/api/"),
      handler: "NetworkOnly",
      options: { precacheFallback: { fallbackURL: "/offline.html" } },
    },
  ],
});

for (const warning of warnings) console.warn(warning);
