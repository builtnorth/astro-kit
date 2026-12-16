/**
 * The kit's QA checks for a site, run with Playwright against its build served by wrangler.
 *
 *   // playwright.config.ts
 *   export default qaConfig();
 *   // qa/kit.spec.ts
 *   kitQa({ origin: site.url, noindex });
 *
 * Form checks cover kit Form markup only (action, honeypot, optional captcha CSP), not which
 * product the site posts to. A site adds its own checks as more *.spec.ts files in qa/.
 */
import { a11yTests, type A11yOptions } from "./a11y.ts";
import { formTests } from "./forms.ts";
import { crawler } from "./pages.ts";
import { securityTests } from "./security.ts";

export { BASE_URL, qaConfig } from "./config.ts";
export { crawler, sitemapPaths } from "./pages.ts";
export { axeViolations, type A11yOptions } from "./a11y.ts";

/**
 * Registers the kit's checks in the calling spec file. `origin` is the site's live origin;
 * `noindex` the paths of pages nothing links to (404, confirmations), so they're checked too.
 * `a11y` adds axe on every page, light and dark (opt-in; needs `@axe-core/playwright`).
 */
export function kitQa(o: {
  origin: string;
  noindex: readonly string[];
  a11y?: boolean | A11yOptions;
}): void {
  const pages = crawler(o);
  securityTests(pages, o);
  formTests(pages, o);
  if (o.a11y) a11yTests(pages, o.a11y === true ? {} : o.a11y);
}
