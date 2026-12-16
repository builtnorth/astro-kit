/**
 * Accessibility: axe on every page the crawler finds, at each width the config runs (phone and
 * desktop), in light and dark. Every page is checked even after one fails, so one run lists
 * everything to fix. Opt-in (`kitQa({ a11y: true })`); needs `@axe-core/playwright`.
 */
import { expect, test, type Page } from "@playwright/test";
import type { Pages } from "./pages.ts";

export interface A11yOptions {
  /** Color schemes to check, for a site that follows the device's (default both). */
  schemes?: ("light" | "dark")[];
  /** Paths to skip, with everything under them ("/embed/"): pages checked another way. */
  skip?: string[];
}

/** WCAG 2.2 AA, plus axe's best practices. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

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
  return results.violations.map(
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

      test(`every page passes axe in ${scheme}`, async ({ page, request }) => {
        const paths = (await pages(request)).filter(
          (path) => !(o.skip ?? []).some((skip) => path.startsWith(skip)),
        );
        test.setTimeout(30_000 + paths.length * 8_000);
        for (const path of paths) {
          await page.goto(path, { waitUntil: "networkidle" });
          await page.evaluate(() => document.fonts.ready);
          expect.soft(await axeViolations(page), `${path} in ${scheme}`).toEqual([]);
        }
      });
    });
  }
}
