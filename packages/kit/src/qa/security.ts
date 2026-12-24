/**
 * The Content-Security-Policy as the browser gets it from Cloudflare's runtime: the nonce
 * Worker must give every HTML page a fresh nonce, and nothing a page loads (hCaptcha included)
 * may be blocked by the policy, or the page breaks for real visitors. Off the live host, the
 * Worker must mark everything noindex so a preview never competes with the site in search.
 */
import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./config.ts";
import { PARTS, partOf, timeFor, type Pages } from "./pages.ts";

const nonceOf = (csp: string | undefined): string | undefined =>
  /(?:^|;\s*)script-src 'nonce-([^']+)'/.exec(csp ?? "")?.[1];

/**
 * Records CSP violations in the page and CSP errors in the console, from the first byte on.
 * The returned function gives what was seen since the last call (so each page reports its own).
 */
async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { cspViolations: string[] }).cspViolations = seen;
    document.addEventListener("securitypolicyviolation", (e) =>
      seen.push(`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} (${e.sourceFile})`),
    );
  });
  const console: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content.Security.Policy/i.test(msg.text()))
      console.push(`console: ${msg.text()}`);
  });
  return async () => [
    ...(await page.evaluate(
      () => (window as unknown as { cspViolations?: string[] }).cspViolations?.splice(0) ?? [],
    )),
    ...console.splice(0),
  ];
}

export function securityTests(pages: Pages, o: { origin: string }): void {
  // Headers don't depend on the screen width, so this runs once rather than per width.
  test("every HTML page, the 404 page included, gets a CSP with a new nonce per request", async ({
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "headers are the same at every width");
    for (const path of [...(await pages(request)), "/qa-no-such-page/"]) {
      const [first, second] = [await request.get(path), await request.get(path)];
      expect.soft(first.headers()["content-type"], `${path}: content type`).toMatch(/^text\/html/);
      const a = nonceOf(first.headers()["content-security-policy"]);
      const b = nonceOf(second.headers()["content-security-policy"]);
      expect.soft(a, `${path}: no nonce in the CSP script-src`).toBeTruthy();
      expect.soft(a, `${path}: the nonce repeats between two requests`).not.toBe(b);
    }
  });

  // A preview (workers.dev, a branch URL, this local server) found by a crawler would compete
  // with the live site in search.
  test("off the live host, every page and file is marked noindex", async ({
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "headers are the same at every width");
    test.skip(
      new URL(o.origin).origin === BASE_URL,
      "the suite is running against the live origin",
    );
    for (const path of [...(await pages(request)), "/robots.txt"]) {
      const res = await request.get(path);
      expect.soft(res.headers()["x-robots-tag"], `${path}: X-Robots-Tag`).toBe("noindex");
    }
  });

  for (let part = 0; part < PARTS; part++) {
    test(`no page triggers a CSP violation (part ${part + 1} of ${PARTS})`, async ({
      page,
      request,
    }, testInfo) => {
      const paths = partOf(await pages(request), part);
      test.setTimeout(timeFor(paths));
      const violations = await watchCsp(page);
      for (const path of paths) {
        await page.goto(path, { waitUntil: "load" });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForLoadState("networkidle");
        expect.soft(await violations(), `${path} at ${testInfo.project.name}`).toEqual([]);
      }
    });
  }

  // Captcha loads only once a form is near the screen or in use, so a plain page load misses
  // anything its script, frames or styles need from the policy.
  test("forms with a captcha raise no CSP violation once it has loaded", async ({
    page,
    request,
  }, testInfo) => {
    const paths = await pages(request);
    test.setTimeout(timeFor(paths));
    await page.route("https://api.web3forms.com/**", (route) => route.abort());
    await page.route(/\/submit\/?$/, (route) => route.abort());
    const violations = await watchCsp(page);
    let formPages = 0;
    for (const path of paths) {
      await page.goto(path, { waitUntil: "load" });
      const form = page.locator("form[data-kit-form][data-captcha]").first();
      if (!(await form.count())) {
        await violations();
        continue;
      }
      const field = form.locator(":is(input, textarea, select):visible").first();
      if (!(await field.count())) {
        await violations();
        continue;
      }
      formPages++;
      await field.focus();
      const kind = await form.getAttribute("data-captcha");
      const frame =
        kind === "turnstile"
          ? form.locator('iframe[src*="challenges.cloudflare.com"]').first()
          : form.locator('iframe[src*="hcaptcha"]').first();
      await expect(
        frame,
        `${path} at ${testInfo.project.name}: ${kind} frame never appeared`,
      ).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState("networkidle");
      expect.soft(await violations(), `${path} at ${testInfo.project.name}`).toEqual([]);
    }
    test.skip(formPages === 0, "no page has a kit form with a captcha");
  });
}
