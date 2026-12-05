/**
 * Finds the site's pages without a hand-kept list, so a new page is checked as soon as it's
 * linked or in the sitemap: crawls internal links from the home page and adds every URL in
 * /sitemap-index.xml (and the sitemaps it lists), plus the `noindex` pages from src/site.ts,
 * which nothing links to (404, confirmations). Links to the live domain count as internal.
 */
import type { APIRequestContext } from "@playwright/test";
import { noindex, site } from "../src/site.ts";

export const BASE_URL = "http://127.0.0.1:8787";

const LIVE_ORIGIN = new URL(site.url).origin;

/** Path on this site for an href, or undefined for other sites, mailto: and the like. */
function internalPath(href: string, from: string): string | undefined {
  let url: URL;
  try {
    url = new URL(href, new URL(from, BASE_URL));
  } catch {
    return undefined;
  }
  if (url.origin !== BASE_URL && url.origin !== LIVE_ORIGIN) return undefined;
  return url.pathname;
}

const locs = (xml: string): string[] =>
  [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1] ?? "");

/** Paths listed in /sitemap-index.xml and the sitemaps it points to. */
export async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const paths = new Set<string>();
  const index = await request.get("/sitemap-index.xml");
  if (!index.ok()) throw new Error(`/sitemap-index.xml returned ${index.status()}`);
  for (const sitemap of locs(await index.text())) {
    const res = await request.get(new URL(sitemap).pathname);
    if (!res.ok()) throw new Error(`${sitemap} returned ${res.status()}`);
    for (const loc of locs(await res.text())) paths.add(new URL(loc).pathname);
  }
  return [...paths].sort();
}

let found: Promise<string[]> | undefined;

/** Every HTML page reachable from /, in the sitemap or in `noindex`, as sorted paths ("/about/"). */
export function pages(request: APIRequestContext): Promise<string[]> {
  found ??= crawl(request);
  return found;
}

async function crawl(request: APIRequestContext): Promise<string[]> {
  const queue = [...new Set(["/", ...(await sitemapPaths(request)), ...noindex])];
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
