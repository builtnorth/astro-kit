/**
 * Every Web3Forms form must send messages to Web3Forms and bring people back to this site, and
 * its honeypot must stay out of reach of people: a person who ticks it has their message
 * silently dropped. Nothing is ever submitted.
 */
import { expect, test } from "@playwright/test";
import type { Pages } from "./pages.ts";

export function formTests(pages: Pages, o: { origin: string }): void {
  test("every Web3Forms form posts to Web3Forms, redirects back here and hides its honeypot", async ({
    page,
    request,
  }, testInfo) => {
    await page.route("https://api.web3forms.com/**", (route) => route.abort());
    let forms = 0;
    for (const path of await pages(request)) {
      await page.goto(path);
      for (const form of await page.locator("form[data-web3form]").all()) {
        forms++;
        const where = `${path} at ${testInfo.project.name}, form ${forms}`;
        expect
          .soft(await form.getAttribute("action"), `${where}: action`)
          .toBe("https://api.web3forms.com/submit");
        expect.soft(await form.getAttribute("method"), `${where}: method`).toBe("post");
        expect
          .soft(await form.locator('input[name="access_key"]').inputValue(), `${where}: access_key`)
          .toMatch(/\S/);

        // An outside redirect would be an open redirect (and the free plan refuses it).
        const redirect = form.locator('input[type="hidden"][name="redirect"]');
        expect.soft(await redirect.count(), `${where}: hidden redirect input`).toBe(1);
        const target = (await redirect.count()) ? await redirect.inputValue() : "";
        expect
          .soft(URL.canParse(target) && new URL(target).origin, `${where}: redirect "${target}"`)
          .toBe(new URL(o.origin).origin);

        const honeypot = form.locator('input[name="botcheck"]');
        expect.soft(await honeypot.count(), `${where}: honeypot input`).toBe(1);
        if (!(await honeypot.count())) continue;
        const reach = await honeypot.evaluate((input) => {
          // Area left after every ancestor that clips its overflow, or 0 if anything hides it.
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
    test.skip(forms === 0, "no page has a Web3Forms form (form[data-web3form])");
  });
}
