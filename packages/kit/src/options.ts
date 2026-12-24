/**
 * The options a site passes to kit(), checked once when the config loads. An unknown key, a
 * misspelt feature or a bad value stops the build with the path to the problem, so nothing is
 * silently ignored. Options are data only (no functions), so the resolved result can be handed
 * to components and routes as JSON.
 */
import { z } from "astro/zod";
import { DIRECTIVES, THIRD_PARTIES, type Directive, type ThirdParty } from "./headers/headers.ts";

const origin = z
  .url({ protocol: /^https?$/ })
  .refine((u) => new URL(u).origin === u, "the origin only, with no path or trailing slash");

/** A path on the site, with a leading and trailing slash: "/posts/". */
const sectionPath = z.string().regex(/^\/(?:[a-z0-9._~-]+\/)*$/i, 'a path like "/posts/"');

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'a 24-hour time like "09:00"');
const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** A business with a place customers visit or an area it serves: its LocalBusiness details. */
const business = z.strictObject({
  address: z.strictObject({
    street: z.string().min(1),
    locality: z.string().min(1),
    region: z.string().min(1),
    postalCode: z.string().min(1),
    /** ISO 3166-1 alpha-2: "US". */
    country: z.string().regex(/^[A-Z]{2}$/, 'a two-letter country code like "US"'),
  }),
  /** E.164 is safest: "+1-555-555-0100". */
  phone: z.string().min(1).optional(),
  hours: z
    .array(z.strictObject({ days: z.array(z.enum(DAYS)).min(1), opens: time, closes: time }))
    .default([]),
  /** Towns, regions or countries served, by name. */
  areaServed: z.array(z.string().min(1)).default([]),
  geo: z
    .strictObject({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
  /** A link to the business on a map. */
  map: z.url().optional(),
  /** "$", "$$"... */
  priceRange: z.string().min(1).optional(),
});

const site = z
  .strictObject({
    name: z.string().min(1),
    /** The live origin, like "https://example.com". Never a dev or preview host. */
    url: origin,
    /** One or two sentences: the home page's description, and the summary in llms.txt. */
    description: z.string().min(1),
    email: z.email().optional(),
    /** The organisation's own profiles (sameAs). */
    social: z.array(z.strictObject({ label: z.string().optional(), href: z.url() })).default([]),
    /** BCP 47 tag for inLanguage and og:locale. */
    language: z.string().default("en-US"),
    /** Leave the site name off a page title that would be longer than this with it (search
     * results cut titles at about 60 characters). Default: every title gets the name. */
    titleMaxLength: z.number().int().positive().optional(),
    /** The schema.org type of the organisation. Default "LocalBusiness" with `business`, else
     * "Organization". Prefer the closest LocalBusiness subtype: "Plumber", "Restaurant"... */
    organizationType: z.string().optional(),
    business: business.optional(),
  })
  .transform((s) => ({
    ...s,
    organizationType: s.organizationType ?? (s.business ? "LocalBusiness" : "Organization"),
  }));

const thirdParty = z.enum(Object.keys(THIRD_PARTIES) as [ThirdParty, ...ThirdParty[]]);

const cspSources = z.partialRecord(
  z.enum(DIRECTIVES as [Directive, ...Directive[]]),
  z.array(z.string()),
);

const headers = z.strictObject({
  /** Third parties the site's pages use; each adds only its own CSP sources. */
  thirdParties: z.array(thirdParty).default([]),
  /** Extra CSP sources per directive, for anything the third-party list doesn't cover. */
  sources: z
    .partialRecord(z.enum(DIRECTIVES as [Directive, ...Directive[]]), z.array(z.string()))
    .default({}),
  /** Pages or sections with their own policy, by path: `csp` replaces the site's (embedded apps,
   * a sandboxed area), `extend` adds sources to it (one page's video frame). Their pages are
   * hashed apart from the site's. */
  paths: z
    .record(
      sectionPath,
      z
        .strictObject({
          /** The section's whole CSP, in place of the site's (a sandboxed area); its inline
           * scripts' hashes are added to script-src. */
          csp: cspSources
            .refine((csp) => (csp["default-src"] ?? []).length > 0, {
              message: "needs a default-src, or the section has no policy at all",
            })
            .optional(),
          /** Sources added to the site's CSP for these pages only (one page's video frame). */
          extend: cspSources.optional(),
          /** Other headers ("X-Robots-Tag": "noindex"); one the site also sends is replaced. */
          headers: z.record(z.string(), z.string()).default({}),
        })
        .refine((o) => !o.csp !== !o.extend, { message: "needs either csp or extend, not both" }),
    )
    .default({}),
});

const robots = z.strictObject({
  /** Paths crawlers should skip, like "/drafts/". */
  disallow: z.array(z.string().startsWith("/")).default([]),
  /** Ask AI training crawlers (GPTBot, ClaudeBot, Google-Extended...) to stay out. Search
   * crawlers, AI search included, are unaffected. */
  blockAiTraining: z.boolean().default(false),
});

/** A sitemap file's name part: "guides" in sitemap-guides.xml. */
const sitemapName = z.string().regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and "-"');

const sitemap = z
  .strictObject({
    /** Indexable pages to leave out anyway. Pages marked noindex are always left out. */
    exclude: z.array(sectionPath).default([]),
    /** One sitemap per section, by path: { "/guides/": "guides" } writes sitemap-guides.xml.
     * Every other page goes in sitemap-pages.xml, and an index lists the files. Search Console
     * then reports each section on its own. Empty: one flat /sitemap.xml. */
    groups: z.record(sectionPath, sitemapName).default({}),
    /** The index's file name when `groups` is set. */
    index: z
      .string()
      .regex(/^[a-z0-9-]+\.xml$/, 'a file name like "sitemap-index.xml"')
      .default("sitemap-index.xml"),
  })
  .refine((o) => !Object.values(o.groups).includes("pages"), {
    message: '"pages" is the file for every page outside the groups; name the group otherwise',
  })
  .refine((o) => new Set(Object.values(o.groups)).size === Object.keys(o.groups).length, {
    message: "two groups share a file name",
  })
  .refine(
    (o) => ![...Object.values(o.groups), "pages"].some((n) => o.index === `sitemap-${n}.xml`),
    {
      message: "the index can't share a name with a group's file",
    },
  );

const llmsTxt = z.strictObject({
  /** A paragraph under the summary. */
  intro: z.string().optional(),
  /** Headings for groups of pages, by path: { "/services/": "Services" }. Other pages go
   * under "Pages". */
  sections: z.record(sectionPath, z.string().min(1)).default({}),
  /** Paths to leave out, with everything under them: { exclude: ["/legal/"] }. */
  exclude: z.array(sectionPath).default([]),
});

const markdown = z.strictObject({
  /** Content collections with a Markdown version, and the path their pages live under:
   * { posts: "/posts/" } serves /posts/<id>.md for /posts/<id>/. */
  collections: z.record(z.string().min(1), sectionPath),
});

const indexNow = z.strictObject({
  /** The site's IndexNow key: 32 hex characters (`openssl rand -hex 16`). Public by design.
   * On without one, the build warns and the deploy skips the ping. */
  key: z
    .string()
    .regex(/^[0-9a-f]{32}$/, "32 lowercase hex characters")
    .optional(),
});

const links = z.strictObject({
  /** Internal paths to leave unchecked, by prefix: pages served by something else. */
  ignore: z.array(z.string().startsWith("/")).default([]),
});

const redirects = z.strictObject({
  /** Target paths to leave unchecked, by prefix: pages published outside this build. Chains,
   * loops and format are still checked. */
  ignore: z.array(z.string().startsWith("/")).default([]),
});

const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'a hex colour like "#ffffff"');

const icons = z.strictObject({
  /** The one source image, from the project root: a square SVG or a PNG of 512px or more. */
  source: z.string().regex(/\.(svg|png)$/i, "an .svg or .png file"),
  /** The browser UI colour (theme-color) and the manifest's colours. */
  themeColor: color.default("#ffffff"),
  backgroundColor: color.default("#ffffff"),
  /** The name under a home-screen icon. Default the site name. */
  shortName: z.string().min(1).max(12).optional(),
});

const securityTxt = z.strictObject({
  /** Where to report a vulnerability: mailto: or https: URLs. Default the site's email. */
  contact: z
    .array(z.string().regex(/^(mailto:|https:\/\/)\S+$/, "a mailto: or https:// URL"))
    .default([]),
  policy: z.url({ protocol: /^https$/ }).optional(),
});

const verification = z.strictObject({
  /** Search Console's HTML-tag token (google-site-verification). */
  google: z
    .string()
    .regex(/^[\w-]+$/)
    .optional(),
  /** Bing Webmaster Tools' token (msvalidate.01). */
  bing: z
    .string()
    .regex(/^[\w-]+$/)
    .optional(),
});

/**
 * A feature: true for its defaults, false for off, or its options; left out, it's `on`.
 * true and false become options or null before the check, rather than a union, so an error
 * inside the options names its own key instead of just the feature.
 */
const feature = <T extends z.ZodType>(schema: T, on: boolean) =>
  z
    .preprocess(
      (value: boolean | z.input<T>) => (value === true ? {} : value === false ? null : value),
      schema.nullable(),
    )
    .prefault(on);

export const optionsSchema = z.strictObject({
  site,
  headers: feature(headers, true),
  robots: feature(robots, true),
  sitemap: feature(sitemap, true),
  /** Ping IndexNow with changed pages after a deploy. */
  indexNow: feature(indexNow, true),
  llmsTxt: feature(llmsTxt, false),
  /** Has no defaults: turning it on means naming the collections. */
  markdown: feature(markdown, false),
  /** The build fails on an internal link to a page or file that isn't in the build. */
  links: feature(links, true),
  /** The build fails on a broken `_redirects`: bad lines, missing targets, chains, loops. */
  redirects: feature(redirects, true),
  /** Has no defaults: turning it on means naming the source image. */
  icons: feature(icons, false),
  /** /.well-known/security.txt. */
  securityTxt: feature(securityTxt, true),
  verification: verification.default({}),
});

export type KitOptions = z.input<typeof optionsSchema>;

/** Each feature resolved: its options, or false when it's off. */
export interface ResolvedOptions {
  site: z.output<typeof site>;
  headers: z.output<typeof headers> | false;
  robots: z.output<typeof robots> | false;
  sitemap: z.output<typeof sitemap> | false;
  /** On with no key: nothing to ping with. */
  indexNow: z.output<typeof indexNow> | false;
  llmsTxt: z.output<typeof llmsTxt> | false;
  markdown: z.output<typeof markdown> | false;
  links: z.output<typeof links> | false;
  redirects: z.output<typeof redirects> | false;
  icons: z.output<typeof icons> | false;
  securityTxt: z.output<typeof securityTxt> | false;
  verification: z.output<typeof verification>;
}

/** Checks and resolves a site's options. Throws one error listing every problem. */
export function resolveOptions(input: unknown): ResolvedOptions {
  const parsed = optionsSchema.safeParse(input);
  if (!parsed.success)
    throw new Error(`@siratik/astro-kit: invalid options\n${z.prettifyError(parsed.error)}`);
  const o = parsed.data;
  const off = <T>(value: T | null) => value ?? false;
  return {
    site: o.site,
    headers: off(o.headers),
    robots: off(o.robots),
    sitemap: off(o.sitemap),
    indexNow: off(o.indexNow),
    llmsTxt: off(o.llmsTxt),
    markdown: off(o.markdown),
    links: off(o.links),
    redirects: off(o.redirects),
    icons: off(o.icons),
    securityTxt: off(o.securityTxt),
    verification: o.verification,
  };
}
