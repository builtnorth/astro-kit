# QA suite

Run before anything is called done: `docker compose run --rm qa` (build, then every check), or
`docker compose run --rm qa pnpm verify` (also types, lint, format and the kit's tests).

The checks come from the kit (`@siratik/astro-kit/qa`): `kit.spec.ts` registers them with the
site's live URL and its `noindex` pages from `src/site.ts`, and `playwright.config.ts` uses the
kit's config. They cover the Content-Security-Policy and its per-request nonce, CSP violations
on every page (hCaptcha included), `X-Robots-Tag: noindex` off the live host, and every
kit Form (`form[data-kit-form]`). The form checks skip on a site with no form.

They run against the built site served by Cloudflare's own runtime (wrangler, with the real
`_headers`, nonce Worker, redirects and 404 page), at 390px and 1440px wide. Pages are found
by crawling from the home page and reading the sitemap, so new pages are checked without
editing the suite.

To add this site's own checks, put more `*.spec.ts` files next to `kit.spec.ts`. They can use
the kit's page crawler:

```ts
import { expect, test } from "@playwright/test";
import { crawler } from "@siratik/astro-kit/qa";
import { noindex, site } from "../src/site.ts";

const pages = crawler({ origin: site.url, noindex });

test("every page has one h1", async ({ page, request }) => {
  for (const path of await pages(request)) {
    await page.goto(path);
    await expect(page.locator("h1"), path).toHaveCount(1);
  }
});
```

The HTML report goes to `qa-report/html/`.
