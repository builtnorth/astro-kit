# Changelog

All notable changes. Versions follow [semver](https://semver.org): a site can take any minor
or patch update without changes; a major update says what to change. While the version is 0.x,
a minor update can be breaking and says so.

## 0.4.0 (2026-12-24)

### Features

- `Head` `titleWithName`: decides for one page whether its title ends with the site name. `true`
  adds it whatever the length, `false` leaves it off. Without it, `site.titleMaxLength` decides, as
  before.

## 0.3.0 (2026-12-24)

### Features

- `site.titleMaxLength`: leaves the site name off a page title that would be longer than this with
  it. Without it, every title gets the name, as before.
- `Head` `organization`: fields added to the organisation's JSON-LD, or put in place of the kit's.

### Fixes

- A title counts as having the site name only when the name stands as whole words: "Example
  Cooking" doesn't name "Example Co".
- `deploy-site.sh` and `publish-folder.sh` stop with an error when their commit or push fails,
  rather than reporting the last commit as published.
- The `Form` honeypot's label says "unchecked".
- QA: the CSP and form checks' time limits grow with the number of pages (a site of about 90 ran
  out), the CSP and axe checks run in four parts at the same time, and
  axe leaves out findings inside another site's frame, which the site can't fix. The frame's own
  title and markup are still checked.

## 0.2.2 (2026-12-16)

### Features

- `Form` `captcha.load: "interact"`: the captcha script loads only once someone starts filling
  the form in, not when it comes into view.
- `Form` `captcha.theme`: `"light"`, `"dark"` or `"auto"` (the device's). A `data-theme` the site
  sets on the widget first wins.
- `Head` `defaultImageAlt`: what the default link preview shows, in place of the site name.
- `bin/publish-folder.sh <name> <source> [--push]`: publishes one built folder (the ones
  `DEPLOY_KEEP` keeps) to the `site` branch beside the site, rewriting `_headers` over everything.
  It shares its branch steps with `deploy-site.sh` (`bin/lib/site-branch.sh`).

## 0.2.1 (2026-12-16)

### Features

- `headers.paths` `extend`: sources added to the site's CSP for one page or section only, beside
  `csp`, which replaces it.
- `redirects.ignore`: target paths left unchecked, for pages published outside the build. Chains,
  loops and the format are still checked.

## 0.2.0 (2026-12-15)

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
- `sitemap.groups` (opt-in): one sitemap per section by path, the rest in `sitemap-pages.xml`,
  and an index (`sitemap.index`, default `sitemap-index.xml`), so Search Console reports each
  section on its own. robots.txt, the `<link rel="sitemap">` tag and the QA crawler follow it.
- `indexNow`: the key file, and `bin/indexnow.sh` submitting only pages whose content changed.
- `llmsTxt` (opt-in): `/llms.txt` from the built pages, grouped by section. `exclude` leaves out
  paths.
- `markdown` (opt-in): `/<section>/<id>.md` for the named collections, linked from each page.
- `@siratik/astro-kit/content`: `articleFields(image)` for article-like collections, with `faq`.
- `deploy-site.sh --push` waits until Cloudflare serves the new build, checks the live security
  headers, then pings IndexNow.
- `deploy-site.sh` settings: `DEPLOY_CHECKS` (must pass before publishing), `DEPLOY_KEEP` (folders
  published another way, kept from the `site` branch with `_headers` rewritten over them) and
  `DEPLOY_INDEXNOW=0` (ping by hand).
- `Head` props: `markdown` (link a Markdown version the site makes itself), `imageBackground`
  (flatten a transparent link preview), `viewport`, and opt-in `speculation` rules; and
  `og:image:type`. `entryMarkdown` is exported as `@siratik/astro-kit/markdown`.
- `headers.paths`: a section with its own CSP and headers in place of the site's, its inline
  scripts hashed apart from the site's.
- The Worker marks everything `X-Robots-Tag: noindex` on any host but the live one.
- `links`: the build fails on an internal link to a page or file it doesn't have, a missing
  trailing slash, or a link through an internal redirect.
- `redirects`: the build fails on a broken `_redirects` (bad lines, missing targets, chains,
  loops, duplicates, Cloudflare's limits).
- `site.business`: address, phone, hours, area served, map location and price range in the
  organisation's JSON-LD; `organizationType` defaults to LocalBusiness with it.
- `icons` (opt-in): favicon, touch icon, manifest icons and the web manifest from one image.
- `securityTxt`: `/.well-known/security.txt`, contact defaulting to the site's email.
- `verification`: Search Console and Bing Webmaster Tools tags.
- `@siratik/astro-kit/qa`: the shared Playwright QA suite (CSP and nonce, forms, preview
  noindex) and its config.
- `Form.astro`: endpoint-agnostic form shell (action, honeypot, optional hCaptcha/Turnstile).
  `Web3Form.astro` is removed; which form product a site uses lives in the site.
- CSP preset `turnstile` for sites that use Cloudflare Turnstile.

## 0.1.0 (never released)

First version, extracted from brand-standard and make68: `securityHeaders()` and
`headersFile()`, the nonce Worker, `Web3Form.astro`, `createSeo()` and `ldJson()`, and
`bin/deploy-site.sh`.
