import { describe, expect, it } from "vitest";
import { checkRedirects, parseRedirects, redirectMap } from "../src/redirects/redirects.ts";

/** What the build serves: /about/, /c/, /posts/ and /llms.txt. */
const FILES = new Set([
  "index.html",
  "about/index.html",
  "c/index.html",
  "posts/index.html",
  "llms.txt",
]);

describe("parseRedirects", () => {
  it("reads rules with their line numbers, 302 when no status is given, and skips comments", () => {
    expect(parseRedirects("# moved\n\n/a /about/ 301\n  /b   /c/  \n")).toEqual({
      rules: [
        { from: "/a", to: "/about/", status: 301, line: 3 },
        { from: "/b", to: "/c/", status: 302, line: 4 },
      ],
      problems: [],
    });
  });
});

describe("checkRedirects", () => {
  // Cloudflare ignores a bad line or the whole file, so a migration's redirects would quietly
  // stop working; a missing target or a chain sends people and crawlers to a 404 or an extra hop.
  it("reports every malformed line, duplicate, loop, chain and missing target by line", () => {
    const lines = [
      "# Redirects for the move",
      "",
      "/a /b/ 301",
      "/b/ /c/ 301",
      "/a /about/ 301",
      "/loop /loop 301",
      "/missing /gone/ 301",
      "/slash /about 301",
      "/query /about/?ref=old#top 301",
      "/text /llms.txt 301",
      "/external https://other.example/x 301",
      "/blog/* /posts/:splat 301",
      "/old/:id /nowhere/:id 301",
      "noslash /about/ 301",
      "/scheme ftp://other.example/ 301",
      "/status /about/ 304",
      "/few",
      "/many /about/ 301 extra",
      `/long${"x".repeat(1000)} /about/ 301`,
    ];
    const at = (text: string) => `line ${lines.indexOf(text) + 1}:`;
    const problems = checkRedirects(lines.join("\n"), FILES);
    expect(problems.sort()).toEqual(
      [
        `${at("/a /b/ 301")} /a -> /b/ -> /c/ is a chain; point /a at /c/`,
        `${at("/a /about/ 301")} /a is already redirected on line 3`,
        `${at("/loop /loop 301")} /loop redirects to itself`,
        `${at("/loop /loop 301")} /loop -> /loop, which isn't in the build`,
        `${at("/missing /gone/ 301")} /missing -> /gone/, which isn't in the build`,
        `${at("/slash /about 301")} /slash -> /about, which isn't in the build (the page is /about/)`,
        `${at("noslash /about/ 301")} "noslash" must start with /`,
        `${at("/scheme ftp://other.example/ 301")} "ftp://other.example/" must be a path or an http(s) URL`,
        `${at("/status /about/ 304")} status 304 isn't one of 200, 301, 302, 303, 307, 308`,
        `${at("/few")} expected "/from /to [status]", got "/few"`,
        `${at("/many /about/ 301 extra")} expected "/from /to [status]", got "/many /about/ 301 extra"`,
        `${at(lines.at(-1) ?? "")} longer than 1000 characters`,
      ].sort(),
    );
  });

  it("accepts a line of exactly 1000 characters and a clean file", () => {
    const line = `/${"x".repeat(1000 - " /about/ 301".length - 1)} /about/ 301`;
    expect(line).toHaveLength(1000);
    expect(checkRedirects(`# ok\n${line}\n/a /about/\n/b /c/ 308\n`, FILES)).toEqual([]);
  });

  // Past these counts Cloudflare ignores the rules beyond its limit.
  it("reports more than 2000 static or 100 dynamic rules", () => {
    const rules = (n: number, rule: (i: number) => string) =>
      Array.from({ length: n }, (_, i) => rule(i)).join("\n");
    const statics = (n: number) => rules(n, (i) => `/s${i} /about/ 301`);
    const dynamics = (n: number) => rules(n, (i) => `/d${i}/* /about/ 301`);
    expect(checkRedirects(`${statics(2000)}\n${dynamics(100)}`, FILES)).toEqual([]);
    expect(checkRedirects(`${statics(2001)}\n${dynamics(101)}`, FILES)).toEqual([
      "2001 static rules; Cloudflare allows 2000",
      "101 rules with * or :placeholders; Cloudflare allows 100",
    ]);
  });
});

describe("redirectMap", () => {
  it("maps each static source to its target, leaving out dynamic rules", () => {
    const map = redirectMap(
      "# x\n/a /about/ 301\n/ext https://other.example/\n/blog/* /posts/:splat\n",
    );
    expect([...map]).toEqual([
      ["/a", "/about/"],
      ["/ext", "https://other.example/"],
    ]);
  });
});
