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

const site = z.strictObject({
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
  /** The schema.org type of the organisation: "Organization", "ProfessionalService"... */
  organizationType: z.string().default("Organization"),
});

const thirdParty = z.enum(Object.keys(THIRD_PARTIES) as [ThirdParty, ...ThirdParty[]]);

const headers = z.strictObject({
  /** Third parties the site's pages use; each adds only its own CSP sources. */
  thirdParties: z.array(thirdParty).default([]),
  /** Extra CSP sources per directive, for anything the third-party list doesn't cover. */
  sources: z
    .partialRecord(z.enum(DIRECTIVES as [Directive, ...Directive[]]), z.array(z.string()))
    .default({}),
});

const robots = z.strictObject({
  /** Paths crawlers should skip, like "/drafts/". */
  disallow: z.array(z.string().startsWith("/")).default([]),
  /** Ask AI training crawlers (GPTBot, ClaudeBot, Google-Extended...) to stay out. Search
   * crawlers, AI search included, are unaffected. */
  blockAiTraining: z.boolean().default(false),
});

const sitemap = z.strictObject({
  /** Indexable pages to leave out anyway. Pages marked noindex are always left out. */
  exclude: z.array(sectionPath).default([]),
});

const llmsTxt = z.strictObject({
  /** A paragraph under the summary. */
  intro: z.string().optional(),
  /** Headings for groups of pages, by path: { "/services/": "Services" }. Other pages go
   * under "Pages". */
  sections: z.record(sectionPath, z.string().min(1)).default({}),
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
  };
}
