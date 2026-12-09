import { defineConfig } from "@playwright/test";

const externalURL = process.env.MIGRATION_BASE_URL;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: externalURL ?? "http://127.0.0.1:4212",
    browserName: "chromium",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  webServer: externalURL ? undefined : {
    command: "pnpm dev",
    url: "http://127.0.0.1:4212",
    reuseExistingServer: false,
  },
});
