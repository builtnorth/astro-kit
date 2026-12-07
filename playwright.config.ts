/**
 * The QA suite (qa/): the kit's config runs it against the built site served by Cloudflare's
 * own runtime (`pnpm serve:dist`: wrangler with the real _headers, nonce Worker, redirects and
 * 404 page), at a phone width and a desktop width. Pass settings to qaConfig() to change them
 * for this site. Run it in Docker: `docker compose run --rm qa`.
 */
import { qaConfig } from "@siratik/astro-kit/qa";

export default qaConfig();
