import { describe, expect, it } from "vitest";
import type { BuiltPage } from "../src/build/pages.ts";
import { checkLinks } from "../src/links/links.ts";

const FILES = new Set([
  "index.html",
  "about/index.html",
  "posts/index.html",
  "posts/welcome/index.html",
  "café/index.html",
  "llms.txt",
]);

const page = (file: string, body: string): BuiltPage => ({
  file,
  html: `<html><head></head><body>${body}</body></html>`,
  noindex: false,
});

const check = (pages: BuiltPage[]) =>
  checkLinks(pages, {
    origin: "https://example.com",
    files: FILES,
    redirects: new Map([
      ["/old/", "/about/"],
      ["/elsewhere", "https://other.example/"],
    ]),
    ignore: ["/admin/"],
  });

describe("checkLinks", () => {
  // A broken internal link is a 404 for a visitor; a link through a redirect or a missing
  // slash is a wasted hop. Links that aren't to this site's files must never fail the build.
  it("reports each broken, redirected or slash-less internal link once, by page", () => {
    const welcome = page(
      "posts/welcome/index.html",
      [
        '<a href="#top">top</a>',
        '<a href="mailto:hi@example.com">mail</a>',
        '<a href="tel:+15555550100">call</a>',
        '<a href="sms:+15555550100">text</a>',
        '<a href="javascript:void(0)">js</a>',
        '<a href="data:text/plain,hi">data</a>',
        '<a href="https://other.example/nope/">other site</a>',
        '<a href="https://example.com/about/">live origin, served</a>',
        '<a href="../">relative, served (/posts/)</a>',
        "<a class='x' href='/llms.txt'>file</a>",
        '<a href="/caf%C3%A9/">escaped, served</a>',
        '<a href="/about/?x=1#team">query and hash</a>',
        '<a href="/admin/settings/">ignored prefix</a>',
        '<a href="/elsewhere">redirects off the site</a>',
        '<a href="https://example.com/gone/">live origin, missing</a>',
        '<a href="other/">relative, missing</a>',
        '<a href="/about">no slash</a>',
        '<a href="/old/">redirected</a>',
        '<a href="/nope/">missing</a>',
        '<a href="/nope/">missing again</a>',
        '<map><area href="/area/" alt="x"></map>',
      ].join(""),
    );
    const home = page(
      "index.html",
      '<a href="posts/welcome/">served</a><a href="nope/">missing</a>',
    );
    expect(check([welcome, home])).toEqual([
      "posts/welcome/index.html: links to /gone/, which isn't in the build",
      "posts/welcome/index.html: links to /posts/welcome/other/, which isn't in the build",
      "posts/welcome/index.html: links to /about; the page is /about/",
      "posts/welcome/index.html: links to /old/, which redirects to /about/; link there",
      "posts/welcome/index.html: links to /nope/, which isn't in the build",
      "posts/welcome/index.html: links to /area/, which isn't in the build",
      "index.html: links to /nope/, which isn't in the build",
    ]);
  });

  // Links in the page's whole HTML count, not only those in <main>: a broken header or footer
  // link is on every page. <link> tags aren't links a visitor follows.
  it("checks <a> links in every part of the page, not <link> tags", () => {
    const html =
      '<html><head><link rel="canonical" href="/gone/"></head>' +
      '<body><header><a href="/h/">h</a></header><footer><a href="/f/">f</a></footer></body></html>';
    expect(check([{ file: "index.html", html, noindex: false }])).toEqual([
      "index.html: links to /h/, which isn't in the build",
      "index.html: links to /f/, which isn't in the build",
    ]);
  });
});
