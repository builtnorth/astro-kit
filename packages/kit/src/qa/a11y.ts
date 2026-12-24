/**
 * Accessibility: axe on every page the crawler finds, at each width the config runs (phone and
 * desktop), in light and dark. Every page is checked even after one fails, so one run lists
 * everything to fix. Opt-in (`kitQa({ a11y: true })`); needs `@axe-core/playwright`.
 */
import { expect, test, type Page } from "@playwright/test";
import { PARTS, partOf, timeFor, type Pages } from "./pages.ts";

export interface A11yOptions {
  /** Color schemes to check, for a site that follows the device's (default both). */
  schemes?: ("light" | "dark")[];
  /** Paths to skip, with everything under them ("/embed/"): pages checked another way. */
  skip?: string[];
}

/** WCAG 2.2 AA, plus axe's best practices. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** Whether a finding is inside another site's frame (a booking widget, a captcha), at any depth:
 * the site can't fix what's in there. The frame element itself (its title) is the site's, and so
 * is what's in a frame of its own, about:blank, srcdoc and data: ones included. `target` is axe's
 * path to the element: the selector of each frame on the way, then the element's. */
async function inForeignFrame(page: Page, target: readonly unknown[]): Promise<boolean> {
  const own = new URL(page.url()).origin;
  let frame = page.mainFrame();
  for (const selector of target.slice(0, -1)) {
    const next = await (await frame.$([selector].flat().join(" ")))?.contentFrame();
    if (!next) return false;
    if (/^https?:/.test(next.url()) && new URL(next.url()).origin !== own) return true;
    frame = next;
  }
  return false;
}

/** axe's findings on the page, each with what it measured, so a failure says what to fix. */
export async function axeViolations(page: Page): Promise<string[]> {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  // `content-visibility: auto` leaves off-screen rows undrawn, and axe can't hit-test a control
  // that isn't drawn (target size), so everything is drawn for the check, then put back.
  const style = await page.addStyleTag({
    content: "* { content-visibility: visible !important; }",
  });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  await style.evaluate((el) => (el as Element).remove());
  for (const v of results.violations) {
    const foreign = await Promise.all(v.nodes.map((n) => inForeignFrame(page, n.target)));
    v.nodes = v.nodes.filter((_, i) => !foreign[i]);
  }
  return results.violations
    .filter((v) => v.nodes.length)
    .map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes
          .map((n) => {
            const why = [...n.any, ...n.all, ...n.none].map((c) => c.message).find(Boolean);
            return why ? `${n.target.join(" ")} [${why}]` : n.target.join(" ");
          })
          .join(", ")})`,
    );
}

export function a11yTests(pages: Pages, o: A11yOptions = {}): void {
  for (const scheme of o.schemes ?? ["light", "dark"]) {
    test.describe(() => {
      test.use({ colorScheme: scheme, reducedMotion: "reduce" });

      for (let part = 0; part < PARTS; part++) {
        test(`every page passes axe in ${scheme} (part ${part + 1} of ${PARTS})`, async ({
          page,
          request,
        }) => {
          const paths = partOf(
            (await pages(request)).filter(
              (path) => !(o.skip ?? []).some((skip) => path.startsWith(skip)),
            ),
            part,
          );
          test.setTimeout(timeFor(paths));
          for (const path of paths) {
            await page.goto(path, { waitUntil: "networkidle" });
            await page.evaluate(() => document.fonts.ready);
            expect.soft(await axeViolations(page), `${path} in ${scheme}`).toEqual([]);
          }
        });
      }
    });
  }
}
