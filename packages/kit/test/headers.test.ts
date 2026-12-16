import { describe, expect, it } from "vitest";
import {
  contentSecurityPolicy,
  headersFile,
  inlineScriptHashes,
  sectionOf,
  type PathHeaders,
  type Sources,
  type ThirdParty,
} from "../src/headers/headers.ts";

// Hashes worked out outside the code under test (openssl dgst -sha256 -binary | base64).
const ALERT = "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='"; // alert(1)
const LOG = "'sha256-3xqCEfNrbhQLAZy5uSLzJ9hNthXm1py/K8hqI37Cvoc='"; // console.log("a")

const ALL: ThirdParty[] = [
  "cloudflare-analytics",
  "hcaptcha",
  "turnstile",
  "calendly",
  "web3forms",
];

const BASE_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; " +
  "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";

/** Directive name to its sources, so policies can be compared without caring about order. */
function parse(csp: string): Map<string, string[]> {
  return new Map(
    csp.split("; ").map((part) => {
      const [name = "", ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
}

/** Sources `csp` has that the base policy doesn't, per directive. */
function added(csp: string): Record<string, string[]> {
  const base = parse(BASE_POLICY);
  const out: Record<string, string[]> = {};
  for (const [name, sources] of parse(csp)) {
    const extra = sources.filter((s) => !(base.get(name) ?? []).includes(s));
    if (extra.length) out[name] = extra.sort();
  }
  return out;
}

const cspLine = (file: string): string => {
  const value = /^ {2}Content-Security-Policy: (.*)$/m.exec(file)?.[1];
  if (value === undefined) throw new Error("no Content-Security-Policy line");
  return value;
};

describe("inlineScriptHashes", () => {
  // A wrong hash blocks a script the site needs; the body alone is what the browser hashes.
  it("hashes the exact body of every inline script that runs, once each, sorted", () => {
    const pages = [
      `<script>alert(1)</script><script type="module" data-astro-exec>console.log("a")</script>`,
      `<script is:inline defer>alert(1)</script>`,
    ];
    expect(inlineScriptHashes(pages)).toEqual([ALERT, LOG].sort());
  });

  // Hashing a src script or a JSON block would allow code the build never meant to run inline.
  it("skips external scripts, JSON data blocks and empty bodies", () => {
    const pages = [
      `<script src="/_astro/a.js">alert(1)</script>`,
      `<script type="application/ld+json">{"@type":"Thing"}</script>`,
      `<script type="application/json">{"a":1}</script>`,
      `<script>  \n </script>`,
    ];
    expect(inlineScriptHashes(pages)).toEqual([]);
  });
});

describe("contentSecurityPolicy", () => {
  // A site that turns nothing on gets the strict base, even after another call loaded it up
  // (third parties and extra sources must never leak from one policy into the next).
  it("writes the strict base policy and leaves out directives with no sources", () => {
    contentSecurityPolicy([`<script>alert(1)</script>`], {
      thirdParties: ALL,
      sources: { "script-src": ["https://cdn.example"], "media-src": ["https://media.example"] },
    });
    expect(contentSecurityPolicy([])).toBe(BASE_POLICY);
  });

  // A preset that opens more than its own hosts widens every site that uses it.
  it("adds only each third party's own sources", () => {
    const hc = ["https://*.hcaptcha.com", "https://hcaptcha.com"];
    const cf = ["https://challenges.cloudflare.com"];
    const expected: Record<ThirdParty, Record<string, string[]>> = {
      "cloudflare-analytics": {
        "script-src": ["https://static.cloudflareinsights.com"],
        "connect-src": ["https://cloudflareinsights.com"],
      },
      hcaptcha: { "script-src": hc, "style-src": hc, "connect-src": hc, "frame-src": hc },
      turnstile: { "script-src": cf, "frame-src": cf, "connect-src": cf },
      calendly: { "frame-src": ["https://calendly.com"] },
      web3forms: { "form-action": ["https://api.web3forms.com", "https://web3forms.com"] },
    };
    for (const name of ALL) {
      expect(added(contentSecurityPolicy([], { thirdParties: [name] }))).toEqual(expected[name]);
    }
  });

  // brand-standard's live policy was hard-coded before the kit; moving to the kit must not
  // widen or narrow it (plus turnstile for sites that use that captcha).
  it("matches brand-standard's live policy with all five third parties", () => {
    const brandStandard =
      "default-src 'self'; " +
      `script-src 'self' https://hcaptcha.com https://*.hcaptcha.com https://challenges.cloudflare.com https://static.cloudflareinsights.com ${ALERT}; ` +
      "style-src 'self' 'unsafe-inline' https://hcaptcha.com https://*.hcaptcha.com; " +
      "img-src 'self' data: blob:; font-src 'self'; " +
      "connect-src 'self' https://hcaptcha.com https://*.hcaptcha.com https://challenges.cloudflare.com https://cloudflareinsights.com; " +
      "frame-src https://hcaptcha.com https://*.hcaptcha.com https://challenges.cloudflare.com https://calendly.com; " +
      "object-src 'none'; base-uri 'self'; " +
      "form-action 'self' https://api.web3forms.com https://web3forms.com; " +
      "frame-ancestors 'none'; upgrade-insecure-requests";
    const csp = contentSecurityPolicy([`<script>alert(1)</script>`], { thirdParties: ALL });
    const sorted = (m: Map<string, string[]>) =>
      Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort()]));
    expect(sorted(parse(csp))).toEqual(sorted(parse(brandStandard)));
  });

  it("adds extra sources per directive, each source once, with inline hashes in script-src", () => {
    const csp = contentSecurityPolicy([`<script>alert(1)</script>`], {
      thirdParties: ["hcaptcha"],
      sources: {
        // The inline script's own hash given again by hand must still appear once.
        "script-src": ["'self'", "https://hcaptcha.com", "https://cdn.example", ALERT],
        "media-src": ["https://media.example"],
      },
    });
    const policy = parse(csp);
    expect(policy.get("script-src")).toEqual([
      "'self'",
      "https://hcaptcha.com",
      "https://*.hcaptcha.com",
      "https://cdn.example",
      ALERT,
    ]);
    expect(policy.get("media-src")).toEqual(["https://media.example"]);
  });

  it("throws on an unknown directive", () => {
    for (const name of ["report-uri", "script-src-elem", "constructor"]) {
      const sources = { [name]: ["https://a.example"] } as Sources;
      expect(() => contentSecurityPolicy([], { sources })).toThrow(/unknown CSP directive/);
    }
  });

  // Object prototype names must not pass as presets (a plain `in` check would let them).
  it("throws on an unknown third party, including Object prototype names", () => {
    for (const name of ["google-analytics", "toString", "constructor", "__proto__"]) {
      expect(() => contentSecurityPolicy([], { thirdParties: [name as ThirdParty] })).toThrow(
        /unknown third party/,
      );
    }
  });

  // A source is written straight into the header and the _headers file: any of these could
  // end the directive, start a new one (e.g. script-src *), add a header line, or make the
  // header value invalid.
  it("throws on any source that could break out of the policy or the file", () => {
    const bad = [
      "https://a.example; script-src *",
      "https://a.example\nX-Frame-Options: ALLOWALL",
      "https://a.example\r",
      "https://a.example *",
      "https://a.example\t*",
      "https://a.example,https://b.example",
      'https://a.example"',
      "https://a.example\\",
      "'self",
      "https://a.example'",
      "'unsafe-inline''",
      "",
      // Control and non-ASCII characters have no place in a header value (hosts are punycode).
      "https://a.example\u0000",
      "https://a.example\u007f",
      "https://a.example\u0085",
      "https://a.example\u001b",
      "https://b\u00fccher.example",
    ];
    for (const source of bad) {
      expect(
        () => contentSecurityPolicy([], { sources: { "connect-src": [source] } }),
        JSON.stringify(source),
      ).toThrow(/invalid CSP source/);
    }
  });
});

describe("headersFile", () => {
  it("writes the CSP and security headers for every page and caches hashed assets for good", () => {
    const file = headersFile([`<script>alert(1)</script>`]);
    expect(file.split("\n")).toEqual([
      "/*",
      `  Content-Security-Policy: ${contentSecurityPolicy([`<script>alert(1)</script>`])}`,
      "  X-Content-Type-Options: nosniff",
      "  X-Frame-Options: DENY",
      "  Referrer-Policy: strict-origin-when-cross-origin",
      "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
      "  Strict-Transport-Security: max-age=31536000",
      "",
      "/_astro/*",
      "  Cache-Control: public, max-age=31536000, immutable",
      "",
    ]);
    expect(parse(cspLine(file)).get("script-src")).toEqual(["'self'", ALERT]);
  });

  // Cloudflare drops _headers lines of 2000 characters or more, which would lose the whole CSP.
  it("keeps a realistic site (ten inline scripts, all five third parties) under 2000 characters", () => {
    const pages = Array.from({ length: 10 }, (_, i) => `<script>window.s${i}=${i}</script>`);
    const file = headersFile(pages, { thirdParties: ALL });
    expect(parse(cspLine(file)).get("script-src")).toHaveLength(15);
    for (const line of file.split("\n")) expect(line.length).toBeLessThan(2000);
  });

  // Writing the line anyway would deploy a site with no CSP at all, silently.
  it("throws instead of writing a CSP line Cloudflare would drop", () => {
    const pages = Array.from({ length: 40 }, (_, i) => `<script>window.s${i}=${i}</script>`);
    expect(() => headersFile(pages, { thirdParties: ALL })).toThrow(/Cloudflare drops lines/);
  });
});

describe("headersFile with per-path sections", () => {
  const SITE = [`<script>alert(1)</script>`];
  const APP = [`<script>console.log("a")</script>`];

  // A section's pages run under the section's policy only. If the site's CSP or any header the
  // section replaces were left on, Cloudflare would send both and the browser would enforce
  // the stricter one, breaking the section; if the site's base leaked in, the section would
  // allow sources it never asked for.
  it("writes each section after the site, replacing the site's CSP and any header it resets", () => {
    const options = {
      paths: {
        "/apps/": {
          csp: { "default-src": ["'self'"], "frame-ancestors": ["https://partner.example"] },
          headers: { "x-frame-options": "SAMEORIGIN", "X-Robots-Tag": "noindex" },
        },
      },
    };
    const file = headersFile(SITE, options, { "/apps/": APP });
    expect(file.startsWith(headersFile(SITE))).toBe(true);
    expect(file.slice(headersFile(SITE).length).split("\n")).toEqual([
      "",
      "/apps/*",
      "  ! Content-Security-Policy",
      "  ! X-Frame-Options",
      `  Content-Security-Policy: default-src 'self'; script-src ${LOG}; frame-ancestors https://partner.example`,
      "  x-frame-options: SAMEORIGIN",
      "  X-Robots-Tag: noindex",
      "",
    ]);
    // The site's CSP hashes only the site's own pages.
    expect(parse(cspLine(file)).get("script-src")).toEqual(["'self'", ALERT]);
  });

  // An extend section is the site's policy plus a few sources (one page's video frame). If it
  // dropped the site's base, third parties or own sources, those pages would break; if the
  // extra sources reached /*, every page would allow them; and each block must hash only its
  // own pages' scripts.
  it("writes an extend section as the whole site policy plus its sources, for its pages only", () => {
    const YT = "https://www.youtube-nocookie.com";
    const options = {
      thirdParties: ["calendly" as const],
      sources: { "img-src": ["https://cdn.example"] },
      paths: { "/watch/": { extend: { "frame-src": [YT], "img-src": ["https://i.ytimg.com"] } } },
    };
    const file = headersFile(SITE, options, { "/watch/": APP });
    const [site = "", watch = ""] = file.split("\n/watch/*\n");
    expect(watch.split("\n")).toEqual([
      "  ! Content-Security-Policy",
      `  Content-Security-Policy: ${contentSecurityPolicy(APP, {
        thirdParties: ["calendly"],
        sources: { "img-src": ["https://cdn.example", "https://i.ytimg.com"], "frame-src": [YT] },
      })}`,
      "",
    ]);
    const policy = parse(cspLine(watch));
    expect(policy.get("frame-src")).toEqual(["https://calendly.com", YT]);
    expect(policy.get("img-src")).toEqual([
      "'self'",
      "data:",
      "blob:",
      "https://cdn.example",
      "https://i.ytimg.com",
    ]);
    expect(policy.get("script-src")).toEqual(["'self'", LOG]);
    expect(policy.has("upgrade-insecure-requests")).toBe(true);

    const sitePolicy = parse(cspLine(site));
    expect(sitePolicy.get("frame-src")).toEqual(["https://calendly.com"]);
    expect(sitePolicy.get("img-src")).not.toContain("https://i.ytimg.com");
    expect(sitePolicy.get("script-src")).toEqual(["'self'", ALERT]);
  });

  // Each of these would let a site's config write a broken or injected _headers file: a new
  // line starts a new rule, a CSP sent as a plain header skips every source check, and a
  // too-long CSP line is dropped by Cloudflare, leaving the section with no CSP at all.
  it("throws on a header or CSP that could break or empty the section's rules", () => {
    const SELF = { "default-src": ["'self'"] };
    const section = (s: Record<string, unknown>) => () =>
      headersFile([], { paths: { "/apps/": { csp: SELF, ...(s as Partial<PathHeaders>) } } }, {});
    const many = Array.from({ length: 40 }, (_, i) => `<script>window.s${i}=${i}</script>`);
    const cases: [string, () => string, RegExp][] = [
      [
        "bad header name",
        section({ headers: { "X Bad": "1" } }),
        /astro-kit headers: invalid header/,
      ],
      ["header name with a colon", section({ headers: { "X-A:": "1" } }), /invalid header/],
      [
        "value with a newline",
        section({ headers: { "X-A": "1\n/*\n  X-Frame-Options: ALLOWALL" } }),
        /invalid header/,
      ],
      ["value with a control char", section({ headers: { "X-A": "a\u0000b" } }), /invalid header/],
      [
        "CSP as a plain header",
        section({ headers: { "content-security-policy": "default-src *" } }),
        /astro-kit headers: set paths\["\/apps\/"\]\.csp/,
      ],
      [
        "bad CSP source",
        section({ csp: { "script-src": ["'self'; script-src *"] } }),
        /astro-kit headers: invalid CSP source/,
      ],
      [
        "unknown CSP directive",
        section({ csp: { "report-uri": ["/r"] } }),
        /astro-kit headers: unknown CSP directive/,
      ],
      // Both would leave it unclear which policy the pages get; neither would drop the site's
      // CSP with nothing in its place.
      [
        "csp and extend",
        section({ extend: { "img-src": ["https://x.example"] } }),
        /astro-kit headers: paths\["\/apps\/"\] needs either csp or extend/,
      ],
      ["neither csp nor extend", section({ csp: undefined }), /needs either csp or extend/],
      [
        "bad extend source",
        section({ csp: undefined, extend: { "script-src": ["'self'; script-src *"] } }),
        /astro-kit headers: invalid CSP source/,
      ],
      [
        "unknown extend directive",
        section({ csp: undefined, extend: { "report-uri": ["/r"] } }),
        /astro-kit headers: unknown CSP directive/,
      ],
      [
        "section CSP line too long",
        () => headersFile([], { paths: { "/apps/": { csp: SELF } } }, { "/apps/": many }),
        /astro-kit headers: the CSP line for paths\["\/apps\/"\].*Cloudflare drops lines/,
      ],
      // Without default-src the block drops the site's CSP and sends next to nothing in its place.
      [
        "section CSP with no default-src",
        section({ csp: { "script-src": ["'self'"] } }),
        /astro-kit headers: paths\["\/apps\/"\]\.csp needs a default-src/,
      ],
      ["empty section CSP", section({ csp: {} }), /needs a default-src/],
    ];
    for (const [label, write, error] of cases) expect(write, label).toThrow(error);
  });
});

describe("sectionOf", () => {
  // A page put in the wrong section gets the wrong CSP: blocked scripts, or a looser policy.
  it("puts a built file in the longest section it sits under, and none for look-alike folders", () => {
    const paths = ["/apps/", "/apps/admin/"];
    expect(sectionOf("apps/x/index.html", paths)).toBe("/apps/");
    expect(sectionOf("apps/admin/index.html", paths)).toBe("/apps/admin/");
    expect(sectionOf("apps-old/index.html", paths)).toBeUndefined();
    expect(sectionOf("index.html", paths)).toBeUndefined();
  });
});
