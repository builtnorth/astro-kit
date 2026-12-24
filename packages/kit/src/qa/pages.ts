/**
 * Finds the site's pages without a hand-kept list, so a new page is checked as soon as it's
 * linked or in the sitemap: crawls internal links from the home page and adds every URL in
 * the sitemap (each file, when it's an index), plus the site's `noindex` pages, which nothing links to (404, confirmations).
 * Links to the live domain count as internal.
 */
import type { APIRequestContext } from "@playwright/test";
import { BASE_URL } from "./config.ts";

const locs = (xml: string): string[] =>
  [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1] ?? "");

/** The sitemap robots.txt names (a grouped site's index), else /sitemap.xml. */
async function sitemapEntry(request: APIRequestContext): Promise<string> {
  const res = await request.get("/robots.txt");
  const line = res.ok() ? /^Sitemap:\s*(\S+)/im.exec(await res.text()) : null;
  return line ? new URL(line[1]!).pathname : "/sitemap.xml";
}

/** Page paths in the site's sitemap, following an index into each of its files. */
export async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const paths = new Set<string>();
  const queue = [await sitemapEntry(request)];
  for (const file of queue) {
    const res = await request.get(file);
    if (!res.ok()) throw new Error(`${file} returned ${res.status()}`);
    const body = await res.text();
    const found = locs(body).map((loc) => new URL(loc).pathname);
    if (/<sitemapindex[\s>]/.test(body)) queue.push(...found.filter((f) => !queue.includes(f)));
    else for (const path of found) paths.add(path);
  }
  return [...paths].sort();
}

/**
 * A crawler for one site. The pages are found once per worker and shared by every test.
 * `origin` is the live origin; `noindex` the paths nothing links to.
 */
export function crawler(o: { origin: string; noindex: readonly string[] }) {
  const liveOrigin = new URL(o.origin).origin;

  /** Path on this site for an href, or undefined for other sites, mailto: and the like. */
  function internalPath(href: string, from: string): string | undefined {
    let url: URL;
    try {
      url = new URL(href, new URL(from, BASE_URL));
    } catch {
      return undefined;
    }
    if (url.origin !== BASE_URL && url.origin !== liveOrigin) return undefined;
    return url.pathname;
  }

  async function crawl(request: APIRequestContext): Promise<string[]> {
    const queue = [...new Set(["/", ...(await sitemapPaths(request)), ...o.noindex])];
    const seen = new Set<string>(queue);
    const html = new Set<string>();
    while (queue.length) {
      const path = queue.shift() ?? "/";
      const res = await request.get(path);
      if (!res.ok() || !res.headers()["content-type"]?.startsWith("text/html")) continue;
      html.add(new URL(res.url()).pathname);
      for (const [, href = ""] of (await res.text()).matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
        const next = internalPath(href, path);
        if (next && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return [...html].sort();
  }

  let found: Promise<string[]> | undefined;

  /** Every HTML page reachable from /, in the sitemap or in `noindex`, as sorted paths ("/about/"). */
  return (request: APIRequestContext): Promise<string[]> => {
    found ??= crawl(request);
    return found;
  };
}

export type Pages = ReturnType<typeof crawler>;

/** Time for a test that opens every page, in milliseconds: it grows with the site. */
export const timeFor = (paths: string[]): number => 30_000 + paths.length * 8_000;

/** The slow checks run as this many tests, each with its share of the pages, so Playwright's
 * workers do them at the same time. Every page is in exactly one part. */
export const PARTS = 4;
export const partOf = (paths: string[], part: number): string[] =>
  paths.filter((_, i) => i % PARTS === part);
