import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { indexable, readFiles, readPage, readPages, served } from "../src/build/pages.ts";

describe("readPage", () => {
  // These values go into sitemap.xml and llms.txt as-is: a value left encoded is published
  // as "&amp;", and a tag picked up from the body (a code sample, a quoted snippet) would
  // replace the page's real canonical or mark it noindex.
  it("reads the head's values decoded and ignores look-alike tags in the body", () => {
    const html =
      `<html lang="en"><head><meta charset="utf-8">` +
      `<title>\n  Fish &amp; Chips &lt;3 &#39;n&apos; &quot;more&quot; &#8212; &#x2603; | Example Co\n</title>` +
      `<link href="https://example.com/a/?x=1&amp;y=2" rel="canonical">` +
      `<meta content='Tom &amp; Jerry' name="description">` +
      `<meta property="article:modified_time" content="2026-03-04T10:00:00.000Z">` +
      `<link rel="alternate" type="application/rss+xml" href="/rss.xml">` +
      `<link rel="alternate" type="text/markdown" href="/a.md">` +
      `</head><body>` +
      `<link rel="canonical" href="https://evil.example/">` +
      `<meta name="robots" content="noindex"><title>Body</title>` +
      `</body></html>`;
    expect(readPage("a/index.html", html)).toEqual({
      file: "a/index.html",
      html,
      canonical: "https://example.com/a/?x=1&y=2",
      noindex: false,
      title: `Fish & Chips <3 'n' "more" \u2014 \u2603 | Example Co`,
      description: "Tom & Jerry",
      modified: "2026-03-04T10:00:00.000Z",
      markdown: "/a.md",
    });
  });

  // noindex is a token in a list; reading it loosely drops a public page from the sitemap or
  // lists a hidden one.
  it("marks a page noindex only when the robots meta has the noindex token", () => {
    const robots = (content: string) =>
      readPage("x.html", `<head><meta name="robots" content="${content}"></head>`).noindex;
    expect(robots("noindex")).toBe(true);
    expect(robots("NOINDEX, follow")).toBe(true);
    expect(robots("follow,noindex")).toBe(true);
    expect(robots("index, follow")).toBe(false);
    expect(robots("nofollow")).toBe(false);
  });
});

describe("readPages and indexable", () => {
  // A nested page missed here is missing from the sitemap, llms.txt and the CSP hashes.
  it("reads every .html file, nested ones included, sorted, and keeps the indexable ones", async () => {
    const root = await mkdtemp(join(tmpdir(), "astro-kit-pages-"));
    try {
      const files: Record<string, string> = {
        "index.html": `<head><link rel="canonical" href="https://example.com/"></head>`,
        "b/c/index.html": `<head><link rel="canonical" href="https://example.com/b/c/"></head>`,
        "a/index.html":
          `<head><link rel="canonical" href="https://example.com/a/">` +
          `<meta name="robots" content="noindex"></head>`,
        "404.html": "<head><title>Not found</title></head>",
        "a/data.json": "{}",
      };
      for (const [file, html] of Object.entries(files)) {
        await mkdir(join(root, file, ".."), { recursive: true });
        await writeFile(join(root, file), html);
      }
      const pages = await readPages(root);
      expect(pages.map((p) => p.file)).toEqual([
        "404.html",
        "a/index.html",
        "b/c/index.html",
        "index.html",
      ]);
      expect(indexable(pages).map((p) => p.file)).toEqual(["b/c/index.html", "index.html"]);

      // The link and redirect checks compare URL paths with these, so the format must match.
      for (const r of [root, `${root}/`]) {
        await mkdir(join(root, ".well-known"));
        await writeFile(join(root, ".well-known", "security.txt"), "x");
        expect([...(await readFiles(r))].sort(), r).toEqual(
          [...Object.keys(files), ".well-known/security.txt"].sort(),
        );
        await rm(join(root, ".well-known"), { recursive: true });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("served", () => {
  it("serves /x/ from x/index.html and /x.txt from x.txt, nothing else", () => {
    const files = new Set(["index.html", "about/index.html", "llms.txt"]);
    expect(served("/", files)).toBe(true);
    expect(served("/about/", files)).toBe(true);
    expect(served("/llms.txt", files)).toBe(true);
    expect(served("/about", files)).toBe(false);
    expect(served("/llms.txt/", files)).toBe(false);
    expect(served("/about/index.html", files)).toBe(true);
    expect(served("/missing/", files)).toBe(false);
  });
});
