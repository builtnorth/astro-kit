# QA suite

Run before anything is called done: `docker compose run --rm qa` (build, then every check), or
`docker compose run --rm qa pnpm verify` (also types, lint, format and the kit's tests).

The checks run against the built site served by Cloudflare's own runtime (wrangler, with the
real `_headers`, nonce Worker, redirects and 404 page), at 390px and 1440px wide. Pages are
found by crawling from the home page and reading the sitemap, so new pages are checked
without editing the suite.

The HTML report goes to `qa-report/html/`.
