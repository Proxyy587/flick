import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e", testMatch: /.*\.spec\.ts/, timeout: 30_000, retries: process.env.CI ? 2 : 0, reporter: "list",
  use: { baseURL: "http://localhost:3100", trace: "off" },
  webServer: { command: "python3 -m http.server 3100 -d apps/web/out", url: "http://localhost:3100", reuseExistingServer: true },
  projects: [{ name: "desktop", use: { viewport: { width: 1280, height: 860 } } }],
});
