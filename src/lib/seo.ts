/** The site's SEO helpers (JSON-LD builders, canonical URLs, titles), from the kit. */
import { createSeo } from "@builtnorth/astro-kit/seo";
import { site } from "../site.ts";

export const seo = createSeo(site);
