import { describe, expect, it } from "vitest";
import { resolveOptions } from "../src/options.ts";

const site = { name: "Example Co", url: "https://example.com", description: "We make examples." };
const KEY = "0123456789abcdef0123456789abcdef";

describe("resolveOptions", () => {
  // Each feature's documented default: on features with their defaults, opt-in ones off.
  it("resolves a site with only `site` to every feature's default", () => {
    expect(resolveOptions({ site })).toStrictEqual({
      site: { ...site, social: [], language: "en-US", organizationType: "Organization" },
      headers: { thirdParties: [], sources: {} },
      robots: { disallow: [], blockAiTraining: false },
      sitemap: { exclude: [] },
      indexNow: {},
      llmsTxt: false,
      markdown: false,
    });
  });

  it("turns `true` into the defaults, keeps `false`, and fills defaults inside objects", () => {
    expect(
      resolveOptions({
        site,
        headers: true,
        robots: false,
        sitemap: { exclude: ["/thanks/"] },
        indexNow: { key: KEY },
        llmsTxt: true,
        markdown: { collections: { posts: "/posts/" } },
      }),
    ).toMatchObject({
      headers: { thirdParties: [], sources: {} },
      robots: false,
      sitemap: { exclude: ["/thanks/"] },
      indexNow: { key: KEY },
      llmsTxt: { sections: {} },
      markdown: { collections: { posts: "/posts/" } },
    });
  });

  // An ignored typo ships a site without the feature it meant to set up, and a bad value
  // ends up in a header, robots.txt or the deploy, so both stop the build and say where.
  it("throws one error naming the key path for any unknown key or bad value", () => {
    const bad: [string, Record<string, unknown>, RegExp][] = [
      ["misspelt feature", { llmsText: true }, /"llmsText"/],
      [
        "unknown nested key",
        { headers: { thirdParty: ["hcaptcha"] } },
        /"thirdParty"\s+→ at headers/,
      ],
      ["unknown site key", { site: { ...site, logo: "x" } }, /"logo"\s+→ at site/],
      ["empty name", { site: { ...site, name: "" } }, /at site\.name/],
      ["url with a path", { site: { ...site, url: "https://example.com/blog" } }, /at site\.url/],
      [
        "url with a trailing slash",
        { site: { ...site, url: "https://example.com/" } },
        /at site\.url/,
      ],
      ["url not http(s)", { site: { ...site, url: "ftp://example.com" } }, /at site\.url/],
      [
        "social href not a URL",
        { site: { ...site, social: [{ href: "nope" }] } },
        /at site\.social\[0\]\.href/,
      ],
      ["markdown: true", { markdown: true }, /at markdown/],
      ["short IndexNow key", { indexNow: { key: KEY.slice(1) } }, /at indexNow\.key/],
      ["uppercase IndexNow key", { indexNow: { key: KEY.toUpperCase() } }, /at indexNow\.key/],
      ["disallow without /", { robots: { disallow: ["drafts/"] } }, /at robots\.disallow\[0\]/],
      ["exclude not a path", { sitemap: { exclude: ["/thanks"] } }, /at sitemap\.exclude\[0\]/],
      [
        "section not a path",
        { llmsTxt: { sections: { posts: "Posts" } } },
        /at llmsTxt\.sections\.posts/,
      ],
      [
        "unknown third party",
        { headers: { thirdParties: ["google-analytics"] } },
        /at headers\.thirdParties\[0\]/,
      ],
      [
        "unknown directive",
        { headers: { sources: { "report-uri": ["/r"] } } },
        /"report-uri"\s+→ at headers\.sources/,
      ],
    ];
    for (const [label, input, path] of bad) {
      let message = "";
      try {
        resolveOptions({ site, ...input });
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, label).toMatch(/^@siratik\/astro-kit: invalid options/);
      expect(message, label).toMatch(path);
    }
  });
});
