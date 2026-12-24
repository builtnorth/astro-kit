/**
 * Every kit form posts somewhere, has a method of post, and keeps its honeypot out of reach.
 * Which endpoint or captcha the site chose is not the kit's concern. Nothing is submitted.
 */
import { expect, test } from "@playwright/test";
import { timeFor, type Pages } from "./pages.ts";

export function formTests(pages: Pages, o: { origin: string }): void {
  test("every kit form posts, and hides its honeypot", async ({ page, request }, testInfo) => {
    const paths = await pages(request);
    test.setTimeout(timeFor(paths));
    // Do not hit live form endpoints from QA.
    await page.route(/\/submit\/?$/, (route) => route.abort());
    await page.route("https://api.web3forms.com/**", (route) => route.abort());

    let forms = 0;
    for (const path of paths) {
      await page.goto(path);
      for (const form of await page.locator("form[data-kit-form]").all()) {
        forms++;
        const where = `${path} at ${testInfo.project.name}, form ${forms}`;
        const action = await form.getAttribute("action");
        expect.soft(action?.trim(), `${where}: action`).toBeTruthy();
        expect.soft(await form.getAttribute("method"), `${where}: method`).toBe("post");

        // If the site put a redirect hidden field, it must stay on this site.
        const redirect = form.locator('input[type="hidden"][name="redirect"]');
        if ((await redirect.count()) === 1) {
          const target = await redirect.inputValue();
          expect
            .soft(URL.canParse(target) && new URL(target).origin, `${where}: redirect "${target}"`)
            .toBe(new URL(o.origin).origin);
        }

        const honeypot = form.locator(".kit-form-honeypot input");
        expect.soft(await honeypot.count(), `${where}: honeypot input`).toBe(1);
        if (!(await honeypot.count())) continue;
        const reach = await honeypot.evaluate((input) => {
          let rect = input.getBoundingClientRect();
          let [left, top, right, bottom] = [rect.left, rect.top, rect.right, rect.bottom];
          for (let el: Element | null = input; el; el = el.parentElement) {
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") {
              left = right;
              break;
            }
            if (s.clipPath.startsWith("inset(50%")) left = right;
            if (el !== input && (s.overflowX !== "visible" || s.overflowY !== "visible")) {
              rect = el.getBoundingClientRect();
              [left, top] = [Math.max(left, rect.left), Math.max(top, rect.top)];
              [right, bottom] = [Math.min(right, rect.right), Math.min(bottom, rect.bottom)];
            }
          }
          return {
            area: Math.max(0, right - left) * Math.max(0, bottom - top),
            tabbable: input.tabIndex >= 0,
            announced: !input.closest('[aria-hidden="true"], [hidden]'),
          };
        });
        expect
          .soft(reach.area, `${where}: honeypot is visible (px² on screen)`)
          .toBeLessThanOrEqual(1);
        expect.soft(reach.tabbable, `${where}: honeypot is in the tab order`).toBe(false);
        expect.soft(reach.announced, `${where}: honeypot is exposed to screen readers`).toBe(false);
      }
    }
    test.skip(forms === 0, "no page has a kit form (form[data-kit-form])");
  });
}
