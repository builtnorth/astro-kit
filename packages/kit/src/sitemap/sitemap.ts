/**
 * The sitemap from the built pages: every indexable page at its canonical URL, with the page's
 * own last change as lastmod where it has one. Google uses lastmod only while it stays
 * accurate, so a page without a real date gets none rather than the build date.
 *
 * Flat by default: one /sitemap.xml. With `groups`, one file per section plus an index, so
 * Search Console reports each section's indexing on its own.
 */
import { indexable, type BuiltPage } from "../build/pages.ts";

export interface SitemapOptions {
  exclude: string[];
  /** Section path to file name part: { "/guides/": "guides" }. */
  groups?: Record<string, string>;
  /** The index's file name when grouped. */
  index?: string;
}

interface Url {
  loc: string;
  lastmod?: string;
}

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

const grouped = (o: SitemapOptions) => Object.keys(o.groups ?? {}).length > 0;

/** The file crawlers start from, as a site path: robots.txt, the <link> tag and QA use it. */
export function sitemapEntry(o: SitemapOptions): string {
  return grouped(o) ? `/${o.index ?? "sitemap-index.xml"}` : "/sitemap.xml";
}

/** Each indexable, non-excluded URL once, sorted. */
function urls(pages: BuiltPage[], exclude: string[]): Url[] {
  const all = indexable(pages)
    .filter((p) => !exclude.includes(new URL(p.canonical).pathname))
    .map((p) => ({ loc: p.canonical, lastmod: p.modified?.slice(0, 10) }))
    .sort((a, b) => a.loc.localeCompare(b.loc));
  return all.filter((u, i) => all.findIndex((v) => v.loc === u.loc) === i);
}

function urlset(list: Url[]): string {
  return [
    HEAD,
    `<urlset ${NS}>`,
    ...list.map(
      (u) =>
        `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`,
    ),
    "</urlset>",
    "",
  ].join("\n");
}

/** One flat sitemap (the default). */
export function sitemapXml(pages: BuiltPage[], options: { exclude: string[] }): string {
  return urlset(urls(pages, options.exclude));
}

/**
 * Every sitemap file to write, by file name. Flat: { "sitemap.xml" }. Grouped: the index plus
 * sitemap-<name>.xml per group that has pages, and sitemap-pages.xml for the rest. A page goes
 * in the group with the longest matching path, so "/guides/money/" can be its own group
 * inside "/guides/". Each index entry carries its newest lastmod, when its pages have any.
 */
export function sitemapFiles(
  pages: BuiltPage[],
  options: SitemapOptions,
  origin: string,
): Record<string, string> {
  const list = urls(pages, options.exclude);
  if (!grouped(options)) return { "sitemap.xml": urlset(list) };

  const prefixes = Object.keys(options.groups!).sort((a, b) => b.length - a.length);
  const byName = new Map<string, Url[]>();
  for (const u of list) {
    const path = new URL(u.loc).pathname;
    const prefix = prefixes.find((p) => path.startsWith(p));
    const name = prefix ? options.groups![prefix]! : "pages";
    byName.set(name, [...(byName.get(name) ?? []), u]);
  }

  const files: Record<string, string> = {};
  const entries: Url[] = [];
  for (const name of [...byName.keys()].sort((a, b) =>
    `sitemap-${a}.xml`.localeCompare(`sitemap-${b}.xml`),
  )) {
    const group = byName.get(name)!;
    const file = `sitemap-${name}.xml`;
    files[file] = urlset(group);
    const dates = group.map((u) => u.lastmod).filter((d): d is string => !!d);
    entries.push({ loc: `${origin}/${file}`, lastmod: dates.sort().at(-1) });
  }
  files[sitemapEntry(options).slice(1)] = [
    HEAD,
    `<sitemapindex ${NS}>`,
    ...entries.map(
      (e) =>
        `  <sitemap><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</sitemap>`,
    ),
    "</sitemapindex>",
    "",
  ].join("\n");
  return files;
}
