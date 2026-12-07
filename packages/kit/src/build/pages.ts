/**
 * The built HTML pages and what their <head> says about them, read once after the build. The
 * sitemap and llms.txt come from this rather than from a hand-kept list, so a new page is
 * included (or a noindex page left out) as soon as it's built.
 */
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

export interface BuiltPage {
  /** Path of the file in the build: "posts/welcome/index.html". */
  file: string;
  html: string;
  /** <link rel="canonical">; pages without one aren't indexable. */
  canonical?: string;
  noindex: boolean;
  title?: string;
  description?: string;
  /** article:modified_time, the page's own last change. */
  modified?: string;
  /** The page's Markdown version (<link rel="alternate" type="text/markdown">). */
  markdown?: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
};

/** Attribute and text values as Astro escapes them, back to plain text. */
export function decode(text: string): string {
  return text
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITIES[e] ?? "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}

/** One attribute of a tag, decoded. */
export const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? decode(m[1] ?? m[2] ?? "") : undefined;
};

/** Reads one page's <head>. */
export function readPage(file: string, html: string): BuiltPage {
  const head = /<head[\s>][\s\S]*?<\/head>/i.exec(html)?.[0] ?? "";
  const tags = [...head.matchAll(/<(?:meta|link)\s[^>]*>/gi)].map((m) => m[0]);
  const meta = (key: string) =>
    tags.find((t) => /^<meta/i.test(t) && (attr(t, "name") ?? attr(t, "property")) === key);
  const link = (rel: string, type?: string) =>
    tags.find(
      (t) => /^<link/i.test(t) && attr(t, "rel") === rel && (!type || attr(t, "type") === type),
    );
  const content = (key: string) => {
    const tag = meta(key);
    return tag ? attr(tag, "content") : undefined;
  };
  const href = (rel: string, type?: string) => {
    const tag = link(rel, type);
    return tag ? attr(tag, "href") : undefined;
  };
  const title = /<title>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  return {
    file,
    html,
    canonical: href("canonical"),
    noindex: /(?:^|,)\s*noindex\s*(?:,|$)/i.test(content("robots") ?? ""),
    title: title === undefined ? undefined : decode(title).trim(),
    description: content("description"),
    modified: content("article:modified_time"),
    markdown: href("alternate", "text/markdown"),
  };
}

/** Every HTML page in the build folder, nested ones included, sorted by file. */
export async function readPages(root: string): Promise<BuiltPage[]> {
  const files = (await readdir(root, { recursive: true }))
    .filter((f) => f.endsWith(".html"))
    .map((f) => f.split("\\").join("/"))
    .sort();
  return Promise.all(files.map(async (f) => readPage(f, await readFile(join(root, f), "utf8"))));
}

/** Every file in the build folder, as paths from its root with no leading slash. */
export async function readFiles(root: string): Promise<Set<string>> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return new Set(
    entries
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name).slice(root.length).split("\\").join("/"))
      .map((f) => f.replace(/^\//, "")),
  );
}

/** Whether a URL path is served from the build as it is: "/about/" by about/index.html,
 * "/llms.txt" by llms.txt. */
export const served = (path: string, files: Set<string>): boolean =>
  files.has(path.endsWith("/") ? `${path.slice(1)}index.html` : path.slice(1));

/** Pages search engines may list: a canonical URL and no noindex. */
export const indexable = (pages: BuiltPage[]): (BuiltPage & { canonical: string })[] =>
  pages.filter((p): p is BuiltPage & { canonical: string } => !!p.canonical && !p.noindex);
