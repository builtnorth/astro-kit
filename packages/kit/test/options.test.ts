import { describe, expect, it } from "vitest";
import { resolveOptions } from "../src/options.ts";

const site = { name: "Example Co", url: "https://example.com", description: "We make examples." };
const KEY = "0123456789abcdef0123456789abcdef";
const ADDRESS = {
  street: "1 Main St",
  locality: "Town",
  region: "ME",
  postalCode: "04000",
  country: "US",
};
const business = (b: Record<string, unknown>) => ({
  site: { ...site, business: { address: ADDRESS, ...b } },
});

describe("resolveOptions", () => {
  // Each feature's documented default: on features with their defaults, opt-in ones off.
  it("resolves a site with only `site` to every feature's default", () => {
    expect(resolveOptions({ site })).toStrictEqual({
      site: { ...site, social: [], language: "en-US", organizationType: "Organization" },
      headers: { thirdParties: [], sources: {}, paths: {} },
      robots: { disallow: [], blockAiTraining: false },
      sitemap: { exclude: [], groups: {}, index: "sitemap-index.xml" },
      indexNow: {},
      llmsTxt: false,
      markdown: false,
      links: { ignore: [] },
      redirects: { ignore: [] },
      icons: false,
      securityTxt: { contact: [] },
      verification: {},
    });
  });

  // The type decides which rich results the organisation can get; a business left as a plain
  // Organization loses its local listing details.
  it("resolves organizationType: as given, else LocalBusiness for a business, else Organization", () => {
    const type = (s: Record<string, unknown>) =>
      resolveOptions({ site: { ...site, ...s } }).site.organizationType;
    expect(type({})).toBe("Organization");
    expect(type({ business: { address: ADDRESS } })).toBe("LocalBusiness");
    expect(type({ business: { address: ADDRESS }, organizationType: "Plumber" })).toBe("Plumber");
    expect(type({ organizationType: "NGO" })).toBe("NGO");
    expect(
      resolveOptions({ site: { ...site, business: { address: ADDRESS } } }).site.business,
    ).toEqual({ address: ADDRESS, hours: [], areaServed: [] });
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
        links: false,
        icons: { source: "src/logo.svg" },
        securityTxt: true,
      }),
    ).toMatchObject({
      links: false,
      icons: { source: "src/logo.svg", themeColor: "#ffffff", backgroundColor: "#ffffff" },
      securityTxt: { contact: [] },
      headers: { thirdParties: [], sources: {} },
      robots: false,
      sitemap: { exclude: ["/thanks/"] },
      indexNow: { key: KEY },
      llmsTxt: { sections: {} },
      markdown: { collections: { posts: "/posts/" } },
    });
  });

  // extend alone is the common case (one page's extra frame source); rejecting it, or letting
  // the replace-only default-src rule apply to it, would block the feature.
  it("accepts a headers section with only extend, with no default-src needed", () => {
    const extend = { "frame-src": ["https://www.youtube-nocookie.com"] };
    expect(resolveOptions({ site, headers: { paths: { "/watch/": { extend } } } }).headers).toEqual(
      {
        thirdParties: [],
        sources: {},
        paths: { "/watch/": { extend, headers: {} } },
      },
    );
  });

  it("keeps titleMaxLength for the page titles", () => {
    expect(resolveOptions({ site: { ...site, titleMaxLength: 60 } }).site.titleMaxLength).toBe(60);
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
      ["title length 0", { site: { ...site, titleMaxLength: 0 } }, /at site\.titleMaxLength/],
      ["title length 60.5", { site: { ...site, titleMaxLength: 60.5 } }, /at site\.titleMaxLength/],
      [
        "title length as text",
        { site: { ...site, titleMaxLength: "60" } },
        /at site\.titleMaxLength/,
      ],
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
        "sitemap group not a path",
        { sitemap: { groups: { guides: "guides" } } },
        /at sitemap\.groups\.guides/,
      ],
      [
        "sitemap group with a bad file name",
        { sitemap: { groups: { "/guides/": "Guides" } } },
        /at sitemap\.groups/,
      ],
      // "pages" holds every page outside the groups; a group of that name would merge into it.
      [
        "sitemap group named pages",
        { sitemap: { groups: { "/p/": "pages" } } },
        /"pages" is the file/,
      ],
      [
        "two sitemap groups, one file",
        { sitemap: { groups: { "/a/": "x", "/b/": "x" } } },
        /two groups share a file name/,
      ],
      [
        "sitemap index named like a group",
        { sitemap: { groups: { "/a/": "x" }, index: "sitemap-x.xml" } },
        /the index can't share a name/,
      ],
      [
        "sitemap index named like the pages file",
        { sitemap: { groups: { "/a/": "x" }, index: "sitemap-pages.xml" } },
        /the index can't share a name/,
      ],
      [
        "sitemap index not an .xml name",
        { sitemap: { index: "../index.xml" } },
        /at sitemap\.index/,
      ],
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
      [
        "headers section not a path",
        { headers: { paths: { "/apps": { csp: { "default-src": ["'self'"] } } } } },
        /at headers\.paths/,
      ],
      [
        "headers section with csp and extend",
        {
          headers: {
            paths: {
              "/x/": { csp: { "default-src": ["'self'"] }, extend: { "img-src": ["data:"] } },
            },
          },
        },
        /needs either csp or extend, not both[^]*at headers\.paths\["\/x\/"\]/,
      ],
      [
        "headers section with neither csp nor extend",
        { headers: { paths: { "/x/": { headers: { "X-Robots-Tag": "noindex" } } } } },
        /needs either csp or extend, not both[^]*at headers\.paths\["\/x\/"\]/,
      ],
      [
        "headers section with no default-src",
        { headers: { paths: { "/apps/": { csp: {} } } } },
        /needs a default-src[^]*at headers\.paths\["\/apps\/"\]\.csp/,
      ],
      [
        "unknown directive in a headers section",
        { headers: { paths: { "/apps/": { csp: { "report-uri": ["/r"] } } } } },
        /"report-uri"\s+→ at headers\.paths/,
      ],
      [
        "lowercase country",
        business({ address: { ...ADDRESS, country: "us" } }),
        /at site\.business\.address\.country/,
      ],
      [
        "hours with no days",
        business({ hours: [{ days: [], opens: "09:00", closes: "17:00" }] }),
        /at site\.business\.hours\[0\]\.days/,
      ],
      [
        "unknown day",
        business({ hours: [{ days: ["Funday"], opens: "09:00", closes: "17:00" }] }),
        /at site\.business\.hours\[0\]\.days\[0\]/,
      ],
      [
        "time past 23:59",
        business({ hours: [{ days: ["Monday"], opens: "09:00", closes: "24:00" }] }),
        /at site\.business\.hours\[0\]\.closes/,
      ],
      [
        "12-hour time",
        business({ hours: [{ days: ["Monday"], opens: "9:00", closes: "17:00" }] }),
        /at site\.business\.hours\[0\]\.opens/,
      ],
      [
        "latitude out of range",
        business({ geo: { latitude: 91, longitude: 0 } }),
        /at site\.business\.geo\.latitude/,
      ],
      [
        "longitude out of range",
        business({ geo: { latitude: 0, longitude: -181 } }),
        /at site\.business\.geo\.longitude/,
      ],
      ["map not a URL", business({ map: "somewhere" }), /at site\.business\.map/],
      ["links.ignore without /", { links: { ignore: ["admin/"] } }, /at links\.ignore\[0\]/],
      ["unknown redirects key", { redirects: { check: false } }, /"check"\s+→ at redirects/],
      [
        "redirects.ignore without /",
        { redirects: { ignore: ["embed/"] } },
        /at redirects\.ignore\[0\]/,
      ],
      ["icons: true (no source)", { icons: true }, /at icons\.source/],
      ["icon source not svg/png", { icons: { source: "logo.jpg" } }, /at icons\.source/],
      [
        "theme colour not hex",
        { icons: { source: "logo.svg", themeColor: "white" } },
        /at icons\.themeColor/,
      ],
      [
        "short name over 12",
        { icons: { source: "logo.svg", shortName: "Thirteen char" } },
        /at icons\.shortName/,
      ],
      [
        "security contact not mailto/https",
        { securityTxt: { contact: ["http://example.com/security"] } },
        /at securityTxt\.contact\[0\]/,
      ],
      [
        "security policy not https",
        { securityTxt: { policy: "http://example.com/policy" } },
        /at securityTxt\.policy/,
      ],
      [
        "verification token with a quote",
        { verification: { google: 'abc" onload="x' } },
        /at verification\.google/,
      ],
      ["verification: true", { verification: true }, /at verification/],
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
