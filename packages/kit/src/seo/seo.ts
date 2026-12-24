/**
 * JSON-LD (schema.org) builders and page-title/canonical helpers. Head.astro builds each page's
 * graph with them; pages add their own nodes (Article, Service, FAQPage) through
 * `import { seo } from "@siratik/astro-kit/seo"`, which is created from the site's options.
 * Every node links to the others by @id.
 */

export type Json = Record<string, unknown>;

export interface SeoSite {
  name: string;
  /** Live origin, no trailing slash: "https://example.com". Never a dev or preview host. */
  url: string;
  description: string;
  email?: string;
  /** Profiles listed as sameAs on the organization. */
  social?: readonly { href: string }[];
  /** BCP 47 language tag for inLanguage. Default "en-US". */
  language?: string;
  /** The longest title the site name is still added to. Default: added to every title. */
  titleMaxLength?: number;
  /** The organisation's schema.org type. Default "Organization". */
  organizationType?: string;
  /** LocalBusiness details, added to the organisation. */
  business?: Business;
}

export interface Business {
  address: {
    street: string;
    locality: string;
    region: string;
    postalCode: string;
    country: string;
  };
  phone?: string;
  hours?: readonly { days: readonly string[]; opens: string; closes: string }[];
  areaServed?: readonly string[];
  geo?: { latitude: number; longitude: number };
  map?: string;
  priceRange?: string;
}

function businessLd(b: Business): Json {
  return {
    address: {
      "@type": "PostalAddress",
      streetAddress: b.address.street,
      addressLocality: b.address.locality,
      addressRegion: b.address.region,
      postalCode: b.address.postalCode,
      addressCountry: b.address.country,
    },
    ...(b.phone ? { telephone: b.phone } : {}),
    ...(b.hours?.length
      ? {
          openingHoursSpecification: b.hours.map((h) => ({
            "@type": "OpeningHoursSpecification",
            dayOfWeek: h.days,
            opens: h.opens,
            closes: h.closes,
          })),
        }
      : {}),
    ...(b.areaServed?.length ? { areaServed: b.areaServed } : {}),
    ...(b.geo ? { geo: { "@type": "GeoCoordinates", ...b.geo } } : {}),
    ...(b.map ? { hasMap: b.map } : {}),
    ...(b.priceRange ? { priceRange: b.priceRange } : {}),
  };
}

export interface Logo {
  /** Absolute URL. */
  url: string;
  width: number;
  height: number;
}

export interface Crumb {
  name: string;
  path: string;
}

export function createSeo(site: SeoSite) {
  const origin = new URL(site.url).origin;
  const language = site.language ?? "en-US";
  const orgId = `${origin}/#organization`;
  const websiteId = `${origin}/#website`;
  // The name as whole words: "Example Cooking" doesn't name "Example Co".
  const named = new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(site.name)}(?![\\p{L}\\p{N}])`, "u");

  /** Absolute URL on the live domain. Throws for anything that would leave it ("//x", a full URL). */
  const abs = (path: string): string => {
    const url = new URL(path, `${origin}/`);
    if (url.origin !== origin)
      throw new Error(`@siratik/astro-kit seo: "${path}" is not a path on ${origin}`);
    return url.href;
  };

  return {
    orgId,
    websiteId,
    abs,

    /** A title ends with the site name, so search results show it the same way, unless it
     * already has it or would pass `titleMaxLength`. `withName` decides for one page: true adds
     * the name whatever the length, false never does. A title never gets the name twice. */
    pageTitle(title: string, withName?: boolean): string {
      const full = `${title} | ${site.name}`;
      const add = withName ?? full.length <= (site.titleMaxLength ?? Infinity);
      return add && !named.test(title) ? full : title;
    },

    /** The organisation, with its logo and, for a business, its address, hours and the rest.
     * `extra` adds or overrides fields. */
    organizationLd(o: { logo: Logo; extra?: Json }): Json {
      return {
        "@type": site.organizationType ?? "Organization",
        "@id": orgId,
        name: site.name,
        url: abs("/"),
        description: site.description,
        logo: { "@type": "ImageObject", ...o.logo },
        image: o.logo.url,
        ...(site.email ? { email: site.email } : {}),
        ...(site.social?.length ? { sameAs: site.social.map((s) => s.href) } : {}),
        ...(site.business ? businessLd(site.business) : {}),
        ...o.extra,
      };
    },

    websiteLd(): Json {
      return {
        "@type": "WebSite",
        "@id": websiteId,
        url: abs("/"),
        name: site.name,
        publisher: { "@id": orgId },
        inLanguage: language,
      };
    },

    webPageLd(page: { path: string; title: string; description: string }): Json {
      return {
        "@type": "WebPage",
        "@id": abs(page.path),
        url: abs(page.path),
        name: page.title,
        description: page.description,
        isPartOf: { "@id": websiteId },
        inLanguage: language,
      };
    },

    /** Breadcrumbs in order, home included. */
    breadcrumbLd(crumbs: Crumb[]): Json {
      return {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          item: abs(c.path),
        })),
      };
    },

    articleLd(a: {
      path: string;
      title: string;
      description: string;
      published: Date;
      updated: Date;
      image?: string;
    }): Json {
      return {
        "@type": "Article",
        headline: a.title,
        description: a.description,
        mainEntityOfPage: { "@id": abs(a.path) },
        datePublished: a.published.toISOString(),
        dateModified: a.updated.toISOString(),
        author: { "@id": orgId },
        publisher: { "@id": orgId },
        ...(a.image ? { image: a.image } : {}),
      };
    },

    serviceLd(s: {
      path: string;
      name: string;
      description: string;
      /** Price; leave out when the service is quoted. */
      price?: number;
      /** ISO 4217. Default "USD". */
      currency?: string;
      /** Default "US". */
      areaServed?: string;
    }): Json {
      return {
        "@type": "Service",
        name: s.name,
        description: s.description,
        url: abs(s.path),
        provider: { "@id": orgId },
        areaServed: s.areaServed ?? "US",
        ...(s.price === undefined
          ? {}
          : {
              offers: {
                "@type": "Offer",
                price: String(s.price),
                priceCurrency: s.currency ?? "USD",
                url: abs(s.path),
              },
            }),
      };
    },

    faqLd(items: { question: string; answer: string }[]): Json {
      return {
        "@type": "FAQPage",
        mainEntity: items.map((q) => ({
          "@type": "Question",
          name: q.question,
          acceptedAnswer: { "@type": "Answer", text: q.answer },
        })),
      };
    },
  };
}

export type Seo = ReturnType<typeof createSeo>;

const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

/**
 * One <script type="application/ld+json"> body. `<` is escaped so content can't close the
 * tag, and U+2028/U+2029 so older parsers don't end the string.
 */
export function ldJson(graph: Json[]): string {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph })
    .replaceAll("<", "\\u003c")
    .replaceAll(LINE_SEPARATOR, "\\u2028")
    .replaceAll(PARAGRAPH_SEPARATOR, "\\u2029");
}

/**
 * Chrome's speculation rules: prerender same-site links once the visitor shows intent (hover,
 * pointer down), except under the excluded paths, downloads, new-tab and nofollow links.
 * Prerendering runs the page's scripts early, so exclude anything with side effects.
 */
export function speculationRules(exclude: string[]): string {
  for (const path of exclude)
    if (!/^\/[^\s*]*$/.test(path))
      throw new Error(`astro-kit speculation: exclude "${path}" must be a path like "/embed/"`);
  return JSON.stringify({
    prerender: [
      {
        where: {
          and: [
            { href_matches: "/*" },
            ...exclude.map((path) => ({ not: { href_matches: `${path}*` } })),
            { not: { selector_matches: "[download], [target=_blank], [rel~=nofollow]" } },
          ],
        },
        eagerness: "moderate",
      },
    ],
  }).replace(/</g, "\\u003c");
}
