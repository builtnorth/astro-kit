/**
 * The QA suite (qa/): runs against the built site served by Cloudflare's own runtime
 * (`pnpm serve:dist`: wrangler with the real _headers, nonce Worker, redirects and 404 page),
 * at a phone width and a desktop width. Run it in Docker: `docker compose run --rm qa`.
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "qa",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "qa-report/html", open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:8787",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: "pnpm -s serve:dist",
    url: "http://127.0.0.1:8787/",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
