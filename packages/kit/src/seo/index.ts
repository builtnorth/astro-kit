/** @siratik/astro-kit/seo: the JSON-LD builders, already set up with the site's options. */
import config from "virtual:@siratik/astro-kit/config";
import { createSeo } from "./seo.ts";

export {
  createSeo,
  ldJson,
  speculationRules,
  type Crumb,
  type Json,
  type Logo,
  type Seo,
} from "./seo.ts";

export const seo = createSeo(config.site);
