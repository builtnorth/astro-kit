/**
 * The Playwright config every site's QA suite runs with: the built site served by Cloudflare's
 * own runtime (`pnpm serve:dist`: wrangler with the real _headers, nonce Worker, redirects and
 * 404 page), at a phone width and a desktop width.
 */
import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test";

/** Where `pnpm serve:dist` serves the build. */
export const BASE_URL = "http://127.0.0.1:8787";

/** The kit's config, with a site's own settings merged over it. */
export function qaConfig(overrides: PlaywrightTestConfig = {}): PlaywrightTestConfig {
  return defineConfig(
    {
      testDir: "qa",
      outputDir: "test-results",
      fullyParallel: true,
      forbidOnly: true,
      retries: 0,
      reporter: [["list"], ["html", { outputFolder: "qa-report/html", open: "never" }]],
      use: {
        baseURL: BASE_URL,
        trace: "retain-on-failure",
      },
      projects: [
        {
          name: "phone",
          use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } },
        },
        {
          name: "desktop",
          use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
        },
      ],
      webServer: {
        command: "pnpm -s serve:dist",
        url: `${BASE_URL}/`,
        reuseExistingServer: false,
        timeout: 120_000,
      },
    },
    overrides,
  );
}
