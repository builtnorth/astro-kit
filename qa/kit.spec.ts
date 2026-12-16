// The kit's checks (CSP and nonce, noindex off the live host, forms, axe) on every page.
import { kitQa } from "@siratik/astro-kit/qa";
import { noindex, site } from "../src/site.ts";

kitQa({ origin: site.url, noindex, a11y: true });
