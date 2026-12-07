/**
 * Checks every internal link in the built pages points at something the build has, so a
 * renamed page or a typo fails the build instead of a visitor. Links to the live domain count
 * as internal. A link that only works through a redirect, or through Cloudflare adding the
 * trailing slash, is reported too: each is a wasted hop.
 */
import { attr, served, type BuiltPage } from "../build/pages.ts";

const SKIP = /^(#|mailto:|tel:|sms:|javascript:|data:)/i;

/** Every problem, as "page: problem", or none. */
export function checkLinks(
  pages: BuiltPage[],
  o: { origin: string; files: Set<string>; redirects: Map<string, string>; ignore: string[] },
): string[] {
  const problems = new Set<string>();
  for (const page of pages) {
    for (const [tag] of page.html.matchAll(/<(?:a|area)\s[^>]*>/gi)) {
      const href = attr(tag, "href")?.trim();
      if (!href || SKIP.test(href)) continue;
      let url: URL;
      try {
        url = new URL(href, `${o.origin}/${page.file}`);
      } catch {
        problems.add(`${page.file}: "${href}" isn't a valid URL`);
        continue;
      }
      if (url.origin !== o.origin) continue;
      let path = url.pathname;
      try {
        path = decodeURI(path);
      } catch {
        // A malformed escape stays as written, and won't match a file.
      }
      if (o.ignore.some((prefix) => path.startsWith(prefix)) || served(path, o.files)) continue;

      const to = o.redirects.get(path);
      if (!path.endsWith("/") && served(`${path}/`, o.files))
        problems.add(`${page.file}: links to ${path}; the page is ${path}/`);
      else if (to?.startsWith("/"))
        problems.add(`${page.file}: links to ${path}, which redirects to ${to}; link there`);
      else if (!to) problems.add(`${page.file}: links to ${path}, which isn't in the build`);
    }
  }
  return [...problems];
}
