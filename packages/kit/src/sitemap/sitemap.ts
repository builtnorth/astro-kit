/**
 * sitemap.xml from the built pages: every indexable page at its canonical URL, with the page's
 * own last change as lastmod where it has one. Google uses lastmod only while it stays
 * accurate, so a page without a real date gets none rather than the build date.
 */
import { indexable, type BuiltPage } from "../build/pages.ts";

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function sitemapXml(pages: BuiltPage[], options: { exclude: string[] }): string {
  const urls = indexable(pages)
    .filter((p) => !options.exclude.includes(new URL(p.canonical).pathname))
    .map((p) => ({ loc: p.canonical, lastmod: p.modified?.slice(0, 10) }))
    .sort((a, b) => a.loc.localeCompare(b.loc));
  const unique = urls.filter((u, i) => urls.findIndex((v) => v.loc === u.loc) === i);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...unique.map(
      (u) =>
        `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
}
