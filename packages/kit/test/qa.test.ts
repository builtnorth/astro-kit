import type { APIRequestContext } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { sitemapPaths } from "../src/qa/pages.ts";

/** A request context serving fixed bodies by path; anything else is a 404. */
function serve(files: Record<string, string>): APIRequestContext {
  return {
    get: async (path: string) => {
      const body = files[path];
      return {
        ok: () => body !== undefined,
        status: () => (body === undefined ? 404 : 200),
        text: async () => body ?? "",
      };
    },
  } as unknown as APIRequestContext;
}

const urlset = (...paths: string[]) =>
  `<urlset>${paths.map((p) => `<url><loc>https://example.com${p}</loc></url>`).join("")}</urlset>`;

describe("sitemapPaths", () => {
  // QA checks the pages it finds here; a grouped sitemap read as a flat one would check the
  // sitemap files instead of the pages, and every section's pages would go unchecked.
  it("follows robots.txt to the index and each file it lists, returning sorted unique page paths", async () => {
    const request = serve({
      "/robots.txt": "User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap-index.xml\n",
      "/sitemap-index.xml":
        "<sitemapindex><sitemap><loc>https://example.com/sitemap-pages.xml</loc></sitemap>" +
        "<sitemap><loc>https://example.com/sitemap-blog.xml</loc></sitemap></sitemapindex>",
      "/sitemap-pages.xml": urlset("/", "/about/"),
      "/sitemap-blog.xml": urlset("/blog/b/", "/blog/a/", "/about/"),
    });
    expect(await sitemapPaths(request)).toEqual(["/", "/about/", "/blog/a/", "/blog/b/"]);
  });

  it("reads /sitemap.xml when robots.txt names no sitemap", async () => {
    expect(await sitemapPaths(serve({ "/sitemap.xml": urlset("/x/") }))).toEqual(["/x/"]);
  });

  // A missing sitemap file must fail QA, not pass it with fewer pages checked.
  it("throws when a file the index lists isn't served", async () => {
    const request = serve({
      "/robots.txt": "Sitemap: https://example.com/sitemap-index.xml\n",
      "/sitemap-index.xml":
        "<sitemapindex><sitemap><loc>https://example.com/sitemap-gone.xml</loc></sitemap></sitemapindex>",
    });
    await expect(sitemapPaths(request)).rejects.toThrow("/sitemap-gone.xml returned 404");
  });
});
