# Changelog

All notable changes. Versions follow [semver](https://semver.org): a site can take any minor
or patch update without changes; a major update says what to change. While the version is 0.x,
a minor update can be breaking and says so.

## 0.2.0 (unreleased)

Renamed to `@siratik/astro-kit`, with one integration, `kit()`, whose options turn each feature
on or off. 0.1.0 was never released, so no site needs to migrate.

### Breaking

- The package is `@siratik/astro-kit` (was `@builtnorth/astro-kit`). The repo stays
  `builtnorth/astro-kit`.
- `securityHeaders()` is gone: use `kit({ site, headers: { thirdParties, sources } })`.
- `createSeo(site)` is now set up by the kit: `import { seo } from "@siratik/astro-kit/seo"`.
  `organizationLd()` takes `{ logo: { url, width, height } }`, and its type comes from
  `site.organizationType`.
- The sitemap is `/sitemap.xml`, written by the kit (drop `@astrojs/sitemap`).
- `deploy-site.sh` requires only `index.html 404.html wrangler.jsonc .assetsignore
.siratik-deploy`; list the rest in `DEPLOY_REQUIRE`.

### Features

- Published on npm (MIT), compiled to JavaScript with type declarations, with provenance:
  `pnpm add @siratik/astro-kit`.

- `kit()` options, checked when the config loads: an unknown key or bad value stops the build.
- `Head.astro`: title, description, robots, canonical, link previews, article dates, sitemap,
  llms.txt and Markdown links, and the JSON-LD graph, with the logo's size.
- `robots`: `/robots.txt` with one group for every crawler, `disallow`, and opt-in
  `blockAiTraining`.
- `sitemap`: `/sitemap.xml` from the built pages; noindex pages left out, lastmod from each
  page's own date.
- `indexNow`: the key file, and `bin/indexnow.sh` submitting only pages whose content changed.
- `llmsTxt` (opt-in): `/llms.txt` from the built pages, grouped by section.
- `markdown` (opt-in): `/<section>/<id>.md` for the named collections, linked from each page.
- `@siratik/astro-kit/content`: `articleFields(image)` for article-like collections, with `faq`.
- `deploy-site.sh --push` waits until Cloudflare serves the new build, checks the live security
  headers, then pings IndexNow.

## 0.1.0 (never released)

First version, extracted from brand-standard and make68: `securityHeaders()` and
`headersFile()`, the nonce Worker, `Web3Form.astro`, `createSeo()` and `ldJson()`, and
`bin/deploy-site.sh`.
