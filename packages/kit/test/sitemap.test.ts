import { describe, expect, it } from "vitest";
import type { BuiltPage } from "../src/build/pages.ts";
import { sitemapEntry, sitemapFiles, sitemapXml } from "../src/sitemap/sitemap.ts";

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

describe("sitemapFiles", () => {
  const origin = "https://example.com";
  const pages = [
    page("https://example.com/"),
    page("https://example.com/about/"),
    page("https://example.com/guides/", { modified: "2026-01-02T00:00:00.000Z" }),
    page("https://example.com/guides/a/", { modified: "2026-03-04T10:00:00.000Z" }),
    page("https://example.com/guides/money/b/", { modified: "2026-02-01T00:00:00.000Z" }),
    page("https://example.com/tools/x/"),
    page("https://example.com/guides/hidden/", { noindex: true }),
  ];
  const locsOf = (body: string | undefined) =>
    [...(body ?? "").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  // Without groups nothing changes for existing sites: one flat sitemap.xml, as before.
  it("writes one flat sitemap.xml when no groups are set", () => {
    const files = sitemapFiles(pages, { exclude: [] }, origin);
    expect(Object.keys(files)).toEqual(["sitemap.xml"]);
    expect(files["sitemap.xml"]).toBe(sitemapXml(pages, { exclude: [] }));
    expect(sitemapEntry({ exclude: [] })).toBe("/sitemap.xml");
  });

  // Search Console reports indexing per sitemap file: each page must land in exactly one
  // file, the most specific group wins, and pages outside every group still get listed.
  it("puts each page in its most specific group, the rest in pages, and indexes them", () => {
    const options = {
      exclude: ["/about/"],
      groups: { "/guides/": "guides", "/guides/money/": "money", "/tools/": "tools" },
      index: "sitemap-index.xml",
    };
    const files = sitemapFiles(pages, options, origin);
    expect(Object.keys(files).sort()).toEqual([
      "sitemap-guides.xml",
      "sitemap-index.xml",
      "sitemap-money.xml",
      "sitemap-pages.xml",
      "sitemap-tools.xml",
    ]);
    expect(locsOf(files["sitemap-guides.xml"])).toEqual([
      "https://example.com/guides/",
      "https://example.com/guides/a/",
    ]);
    expect(locsOf(files["sitemap-money.xml"])).toEqual(["https://example.com/guides/money/b/"]);
    expect(locsOf(files["sitemap-tools.xml"])).toEqual(["https://example.com/tools/x/"]);
    expect(locsOf(files["sitemap-pages.xml"])).toEqual(["https://example.com/"]);
    expect(sitemapEntry(options)).toBe("/sitemap-index.xml");
    // Each index entry carries the newest lastmod of its pages, and none when they have none.
    expect(files["sitemap-index.xml"]).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <sitemap><loc>https://example.com/sitemap-guides.xml</loc><lastmod>2026-03-04</lastmod></sitemap>",
        "  <sitemap><loc>https://example.com/sitemap-money.xml</loc><lastmod>2026-02-01</lastmod></sitemap>",
        "  <sitemap><loc>https://example.com/sitemap-pages.xml</loc></sitemap>",
        "  <sitemap><loc>https://example.com/sitemap-tools.xml</loc></sitemap>",
        "</sitemapindex>",
        "",
      ].join("\n"),
    );
  });

  // An empty sitemap file listed in the index shows up in Search Console as a sitemap with
  // nothing in it; a group with no pages is left out instead.
  it("leaves out groups with no pages", () => {
    const files = sitemapFiles(
      pages,
      { exclude: [], groups: { "/tools/": "tools", "/empty/": "empty" }, index: "sitemap.xml" },
      origin,
    );
    expect(Object.keys(files).sort()).toEqual([
      "sitemap-pages.xml",
      "sitemap-tools.xml",
      "sitemap.xml",
    ]);
    expect(locsOf(files["sitemap.xml"])).not.toContain("https://example.com/sitemap-empty.xml");
  });
});
