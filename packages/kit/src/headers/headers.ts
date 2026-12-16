import { createHash } from "node:crypto";

/**
 * Cloudflare `_headers` for a built site. Scripts are locked to this origin, the third parties
 * the site turns on, and the exact inline scripts the build produced (by sha256), so an
 * injected script can't run. The nonce Worker (./worker.ts) also adds a per-request nonce for
 * the scripts Cloudflare injects. Styles allow inline (Astro's scoped style attributes; inline
 * CSS can't run code).
 */

export type Directive =
  | "default-src"
  | "script-src"
  | "style-src"
  | "img-src"
  | "font-src"
  | "connect-src"
  | "frame-src"
  | "media-src"
  | "worker-src"
  | "manifest-src"
  | "object-src"
  | "base-uri"
  | "form-action"
  | "frame-ancestors";

/** Directives in the order they're written; a directive with no sources is left out. */
export const DIRECTIVES: readonly Directive[] = [
  "default-src",
  "script-src",
  "style-src",
  "img-src",
  "font-src",
  "connect-src",
  "frame-src",
  "media-src",
  "worker-src",
  "manifest-src",
  "object-src",
  "base-uri",
  "form-action",
  "frame-ancestors",
];

export type Sources = Partial<Record<Directive, string[]>>;

const HCAPTCHA = ["https://hcaptcha.com", "https://*.hcaptcha.com"];

/** Third parties a site can turn on. Each adds only the sources it needs. */
export const THIRD_PARTIES = {
  /** Cloudflare Web Analytics (cookieless; Cloudflare adds the beacon to each page). */
  "cloudflare-analytics": {
    "script-src": ["https://static.cloudflareinsights.com"],
    "connect-src": ["https://cloudflareinsights.com"],
  },
  /** hCaptcha on forms: script, challenge frames, styles and API. */
  hcaptcha: {
    "script-src": HCAPTCHA,
    "style-src": HCAPTCHA,
    "connect-src": HCAPTCHA,
    "frame-src": HCAPTCHA,
  },
  /** Cloudflare Turnstile on forms. */
  turnstile: {
    "script-src": ["https://challenges.cloudflare.com"],
    "frame-src": ["https://challenges.cloudflare.com"],
    "connect-src": ["https://challenges.cloudflare.com"],
  },
  /** Calendly booking frame. */
  calendly: {
    "frame-src": ["https://calendly.com"],
  },
  /**
   * Web3Forms as a form-action target when a site posts there. The form component does not
   * know about Web3Forms; this only opens the CSP for sites that choose that endpoint.
   */
  web3forms: {
    "form-action": ["https://api.web3forms.com", "https://web3forms.com"],
  },
} as const satisfies Record<string, Sources>;

export type ThirdParty = keyof typeof THIRD_PARTIES;

/** A section with its own policy in place of the site's. */
/** A section with its own CSP: `csp` replaces the site's, `extend` adds to it (one of the two). */
export interface PathHeaders {
  /** The section's whole CSP, in place of the site's: a sandboxed area. Its own inline scripts'
   * hashes are added to script-src. */
  csp?: Sources;
  /** Sources added to the site's CSP for these pages only: one page's video frame. */
  extend?: Sources;
  /** Other headers for the section ("X-Robots-Tag": "noindex"). One the site also sends is
   * replaced, not combined with the site's. */
  headers?: Record<string, string>;
}

export interface HeadersOptions {
  /** Third parties the site's pages use. */
  thirdParties?: ThirdParty[];
  /** Extra sources per directive, for anything the third-party list doesn't cover. */
  sources?: Sources;
  /** Sections with their own headers, by path: { "/embed/": { csp, headers } }. Their pages
   * are hashed apart from the site's. */
  paths?: Record<string, PathHeaders>;
}

const BASE: Record<Directive, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  "connect-src": ["'self'"],
  "frame-src": [],
  "media-src": [],
  "worker-src": [],
  "manifest-src": [],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

/** Cloudflare drops `_headers` lines of 2000 characters or more, which would lose the CSP. */
export const MAX_LINE = 2000;

/** Printable ASCII only: no control characters (hosts in a CSP are punycode). */
const PRINTABLE = /^[\x21-\x7e]+$/;

/** One CSP source expression: no spaces, quotes, commas or semicolons that could break out. */
const SOURCE =
  /^(?:'[a-z0-9+/=-]+'|[a-z][a-z0-9+.-]*:(?:\/\/[^\s;,'"\\]+)?|[^\s;,'"\\:]+(?::\d+)?)$/i;

/** Inline scripts that run (no src, not a JSON data block). */
const INLINE_SCRIPT =
  /<script(?![^>]*\ssrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>([\s\S]*?)<\/script>/g;

export function inlineScriptHashes(html: string[]): string[] {
  const hashes = new Set<string>();
  for (const page of html) {
    for (const [, body] of page.matchAll(INLINE_SCRIPT)) {
      if (body!.trim())
        hashes.add(`'sha256-${createHash("sha256").update(body!).digest("base64")}'`);
    }
  }
  return [...hashes].sort();
}

/** Adds checked sources to a policy. Throws on an unknown directive or a bad source. */
function addSources(policy: Record<Directive, string[]>, extra: Sources, from: string): void {
  for (const [directive, sources] of Object.entries(extra)) {
    if (!DIRECTIVES.includes(directive as Directive))
      throw new Error(`astro-kit headers: unknown CSP directive "${directive}" in ${from}`);
    for (const source of sources ?? []) {
      if (!PRINTABLE.test(source) || !SOURCE.test(source))
        throw new Error(`astro-kit headers: invalid CSP source "${source}" in ${from}`);
      const list = policy[directive as Directive];
      if (!list.includes(source)) list.push(source);
    }
  }
}

const written = (policy: Record<Directive, string[]>) =>
  DIRECTIVES.filter((d) => policy[d].length).map((d) => `${d} ${policy[d].join(" ")}`);

/** The site's Content-Security-Policy value. Throws on an unknown third party or a bad source. */
export function contentSecurityPolicy(html: string[], options: HeadersOptions = {}): string {
  const policy = structuredClone(BASE);
  const add = (extra: Sources, from: string) => addSources(policy, extra, from);
  for (const name of options.thirdParties ?? []) {
    if (!Object.hasOwn(THIRD_PARTIES, name))
      throw new Error(`astro-kit headers: unknown third party "${name}"`);
    add(THIRD_PARTIES[name], `third party "${name}"`);
  }
  add(options.sources ?? {}, "sources");
  for (const hash of inlineScriptHashes(html))
    if (!policy["script-src"].includes(hash)) policy["script-src"].push(hash);

  return [...written(policy), "upgrade-insecure-requests"].join("; ");
}

/** A section's own policy: exactly its sources, plus its inline scripts' hashes. */
export function pathPolicy(html: string[], csp: Sources, path: string): string {
  const policy = Object.fromEntries(DIRECTIVES.map((d) => [d, [] as string[]])) as Record<
    Directive,
    string[]
  >;
  addSources(policy, csp, `paths["${path}"]`);
  // An empty policy would drop the site's CSP and put nothing in its place.
  if (!policy["default-src"].length)
    throw new Error(
      `astro-kit headers: paths["${path}"].csp needs a default-src ("'none'", "'self'")`,
    );
  for (const hash of inlineScriptHashes(html))
    if (!policy["script-src"].includes(hash)) policy["script-src"].push(hash);
  return written(policy).join("; ");
}

/** Headers the site's /* block sends, which a section replaces rather than combines with. */
const SITE_HEADERS = [
  "Content-Security-Policy",
  "X-Content-Type-Options",
  "X-Frame-Options",
  "Referrer-Policy",
  "Permissions-Policy",
  "Strict-Transport-Security",
];

const HEADER_NAME = /^[A-Za-z0-9-]+$/;
const HEADER_VALUE = /^[\x20-\x7e]+$/;

function cspLine(csp: string, where: string): string {
  const line = `  Content-Security-Policy: ${csp}`;
  if (line.length >= MAX_LINE)
    throw new Error(
      `astro-kit headers: the CSP line for ${where} is ${line.length} characters; Cloudflare ` +
        `drops lines of ${MAX_LINE} or more. Move inline scripts into files (fewer hashes) or trim sources.`,
    );
  return line;
}

/** The site's extra sources with a section's added. */
function merged(base: Sources = {}, extra: Sources): Sources {
  const out: Sources = structuredClone(base);
  for (const [d, list] of Object.entries(extra) as [Directive, string[]][])
    out[d] = [...(out[d] ?? []), ...list];
  return out;
}

/** A section's block, written after the site's so `! Name` can drop what it replaces. */
function pathBlock(
  path: string,
  section: PathHeaders,
  html: string[],
  options: HeadersOptions,
): string[] {
  if (!section.csp === !section.extend)
    throw new Error(`astro-kit headers: paths["${path}"] needs either csp or extend`);
  const extra = Object.entries(section.headers ?? {});
  for (const [name, value] of extra) {
    if (!HEADER_NAME.test(name) || !HEADER_VALUE.test(value))
      throw new Error(`astro-kit headers: invalid header "${name}" in paths["${path}"]`);
    if (name.toLowerCase() === "content-security-policy")
      throw new Error(`astro-kit headers: set paths["${path}"].csp or .extend, not a CSP header`);
  }
  const replaced = SITE_HEADERS.filter(
    (h) =>
      h === "Content-Security-Policy" ||
      extra.some(([name]) => name.toLowerCase() === h.toLowerCase()),
  );
  return [
    `${path}*`,
    ...replaced.map((h) => `  ! ${h}`),
    cspLine(
      section.csp
        ? pathPolicy(html, section.csp, path)
        : contentSecurityPolicy(html, {
            ...options,
            sources: merged(options.sources, section.extend!),
          }),
      `paths["${path}"]`,
    ),
    ...extra.map(([name, value]) => `  ${name}: ${value}`),
    "",
  ];
}

/**
 * The whole `_headers` file. `html` is the site's pages; `pathHtml` each section's own pages,
 * by its path in `options.paths`. Throws if a CSP line is too long for Cloudflare.
 */
export function headersFile(
  html: string[],
  options: HeadersOptions = {},
  pathHtml: Record<string, string[]> = {},
): string {
  return [
    "/*",
    cspLine(contentSecurityPolicy(html, options), "the site"),
    "  X-Content-Type-Options: nosniff",
    "  X-Frame-Options: DENY",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
    "  Strict-Transport-Security: max-age=31536000",
    "",
    // Hashed file names: a changed file gets a new name, so these can be cached for good.
    "/_astro/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
    ...Object.entries(options.paths ?? {}).flatMap(([path, section]) =>
      pathBlock(path, section, pathHtml[path] ?? [], options),
    ),
  ].join("\n");
}

/** The section a built file belongs to: the longest `paths` key it sits under, if any. */
export function sectionOf(file: string, paths: string[]): string | undefined {
  const url = `/${file.replaceAll("\\", "/")}`;
  return [...paths].sort((a, b) => b.length - a.length).find((p) => url.startsWith(p));
}
