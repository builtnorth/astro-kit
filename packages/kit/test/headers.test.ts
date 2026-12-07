import { describe, expect, it } from "vitest";
import {
  contentSecurityPolicy,
  headersFile,
  inlineScriptHashes,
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
