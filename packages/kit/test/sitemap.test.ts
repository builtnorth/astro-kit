import { describe, expect, it } from "vitest";
import type { BuiltPage } from "../src/build/pages.ts";
import { sitemapXml } from "../src/sitemap/sitemap.ts";

const page = (canonical: string | undefined, extra: Partial<BuiltPage> = {}): BuiltPage => ({
  file: "x.html",
  html: "",
  canonical,
  noindex: false,
  ...extra,
});

describe("sitemapXml", () => {
  // Listing a noindex, excluded or duplicate URL sends crawlers mixed signals; an unescaped
  // & makes the whole file invalid XML; a made-up lastmod makes Google ignore every lastmod.
  it("lists each indexable, non-excluded URL once, sorted and escaped, with real lastmods", () => {
    const pages = [
      page("https://example.com/b/", { modified: "2026-03-04T10:00:00.000Z" }),
      page("https://example.com/a/?x=1&y=<2>"),
      page("https://example.com/b/"),
      page("https://example.com/"),
      page("https://example.com/hidden/", { noindex: true }),
      page(undefined),
      page("https://example.com/thanks/"),
    ];
    expect(sitemapXml(pages, { exclude: ["/thanks/"] })).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <url><loc>https://example.com/</loc></url>",
        "  <url><loc>https://example.com/a/?x=1&amp;y=&lt;2&gt;</loc></url>",
        "  <url><loc>https://example.com/b/</loc><lastmod>2026-03-04</lastmod></url>",
        "</urlset>",
        "",
      ].join("\n"),
    );
  });
});
