// The kit's checks (CSP and nonce, noindex off the live host, Web3Forms forms) on every page.
import { kitQa } from "@siratik/astro-kit/qa";
import { noindex, site } from "../src/site.ts";

kitQa({ origin: site.url, noindex });
