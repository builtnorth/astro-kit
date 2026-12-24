# Siratik Astro Kit

`@siratik/astro-kit`: the shared plumbing of Built North's Astro sites, which are static builds
served by Cloudflare Workers. A site adds one integration, `kit()`, and turns features on or off
in its options. Fix something here once, release it, and every site gets it when it bumps the
version. Sites own their design and content; the kit holds behaviour only, with no styles and
nothing specific to one site.

## Install

```sh
pnpm add @siratik/astro-kit
```

Needs Astro 7 and Node 26. Releases are published from GitHub Actions with
[provenance](https://docs.npmjs.com/generating-provenance-statements), so each version on npm
links to the commit and workflow that built it.

To update: `pnpm update @siratik/astro-kit` (in Docker, for Built North sites). Read
[CHANGELOG.md](CHANGELOG.md) first: while the version is 0.x, a minor version can need changes in
the site; after 1.0, only a major one.

## Setup

```ts
// astro.config.ts
import kit from "@siratik/astro-kit";

export default defineConfig({
  site: "https://example.com",
  trailingSlash: "always",
  integrations: [
    kit({
      site: {
        name: "Example",
        url: "https://example.com",
        description: "One or two sentences about the business.",
        email: "hello@example.com",
        social: [{ label: "Instagram", href: "https://www.instagram.com/example" }],
      },
      headers: { thirdParties: ["hcaptcha", "web3forms"] },
      indexNow: { key: "0123456789abcdef0123456789abcdef" },
    }),
  ],
});
```

The options are checked when the config loads. An unknown key, a misspelt feature or a bad
value stops the build and names the problem, so nothing is silently ignored.

## Features

Each feature is `true` (its defaults), `false` (off) or its options.

| Option         | Default | What it does                                                                                    |
| -------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `site`         | needed  | Name, live URL, description, email, profiles: used by every feature                             |
| `headers`      | on      | `_headers` with a strict CSP (inline-script hashes) and security headers, plus the nonce Worker |
| `robots`       | on      | `/robots.txt`: one group for every crawler, the sitemap line                                    |
| `sitemap`      | on      | `/sitemap.xml` from the built pages, with each page's own last change as lastmod; opt-in groups |
| `indexNow`     | on      | After a deploy, the deploy script tells IndexNow which pages changed. Needs `{ key }`           |
| `llmsTxt`      | off     | `/llms.txt` from the built pages, grouped by section                                            |
| `markdown`     | off     | A Markdown version of each entry of the named collections, linked from its page                 |
| `links`        | on      | The build fails on an internal link to anything the build doesn't have                          |
| `redirects`    | on      | The build fails on a broken `_redirects`: bad lines, missing targets, chains, loops, limits     |
| `icons`        | off     | Favicon, touch icon, manifest icons and the web manifest from one image. Needs `{ source }`     |
| `securityTxt`  | on      | `/.well-known/security.txt`, with the site's email as the contact                               |
| `verification` | none    | Search Console and Bing Webmaster Tools verification tags: `{ google, bing }`                   |

### site

| Key                | Default   | Notes                                                              |
| ------------------ | --------- | ------------------------------------------------------------------ |
| `name`             | needed    | Ends every page title: "About \| Example"                          |
| `url`              | needed    | The live origin, no path or trailing slash. Never a dev host       |
| `description`      | needed    | The organisation's description, and llms.txt's summary             |
| `email`            | none      | On the organisation's JSON-LD and in llms.txt                      |
| `social`           | `[]`      | `{ label?, href }`: the organisation's sameAs                      |
| `language`         | `"en-US"` | inLanguage and og:locale                                           |
| `titleMaxLength`   | none      | Leaves the name off a title that would be longer than this with it |
| `organizationType` | see notes | `"LocalBusiness"` with `business`, else `"Organization"`           |
| `business`         | none      | A local business's address, hours and the rest (below)             |

For a business customers visit, or one that serves an area, `business` adds what Google shows for
local results to the organisation's JSON-LD. Set `organizationType` to the closest LocalBusiness
subtype where there is one (`"Plumber"`, `"Restaurant"`, `"Dentist"`...).

```ts
business: {
  address: { street: "1 Main St", locality: "Portland", region: "ME", postalCode: "04101", country: "US" },
  phone: "+1-207-555-0100",
  hours: [{ days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], opens: "09:00", closes: "17:00" }],
  areaServed: ["Portland", "Cumberland County"],
  geo: { latitude: 43.66, longitude: -70.26 },
  map: "https://maps.app.goo.gl/...",
  priceRange: "$$",
}
```

Only what the site shows and the business confirms: the address and hours must match its Google
Business Profile.

### headers

```ts
headers: {
  // Only what the site's pages use. Each adds just its own CSP sources.
  thirdParties: ["cloudflare-analytics", "hcaptcha", "web3forms"],
  // Anything else, per directive:
  sources: { "frame-src": ["https://www.youtube-nocookie.com"] },
}
```

Third parties: `cloudflare-analytics`, `hcaptcha`, `turnstile`, `calendly`, `web3forms`.
`web3forms` only opens `form-action` for sites that post there; the form component does not
know about it. Add a new preset to `src/headers/headers.ts` when a second site needs it.

A section can have its own policy in place of the site's, such as embedded apps that must not
reach the network or be indexed:

```ts
headers: {
  paths: {
    "/embed/": {
      // The section's whole CSP: nothing from the site's policy carries over.
      csp: { "default-src": ["'none'"], "style-src": ["'unsafe-inline'"], "img-src": ["data:"] },
      headers: { "X-Robots-Tag": "noindex" },
    },
  },
}
```

A page or section that needs one more source than the rest of the site adds it with `extend`,
rather than opening `sources` for every page:

```ts
headers: {
  paths: {
    // The site's whole policy, plus a video frame, on this page only.
    "/tour/": { extend: { "frame-src": ["https://www.youtube-nocookie.com"] } },
  },
}
```

Each path takes `csp` (replace) or `extend` (add), not both. Its pages' inline scripts are hashed into its own `script-src`, not the site's. The section's
`csp` must set `default-src`, since nothing from the site's policy applies. The block is
written after the site's and drops the site's CSP (`! Content-Security-Policy`), and any other
header it sets the site also sends, so Cloudflare doesn't combine the two. Pages added to a
section after the build (published separately) are hashed when the deploy keeps them
(`DEPLOY_KEEP`, below).

The build fails rather than writing a broken policy if a source contains anything that could
break out of the policy (spaces, `;`, quotes), or if the CSP line reaches 2000 characters
(Cloudflare silently drops longer lines, which would remove the whole policy). Fewer inline
scripts means fewer hashes.

The integration also copies `worker.ts` into the build. The site's `public/wrangler.jsonc` points
at it and keeps hashed files away from it:

```jsonc
{
  "name": "example-site",
  "main": "worker.ts",
  "compatibility_date": "2026-12-01",
  "assets": {
    "directory": ".",
    "binding": "ASSETS",
    "html_handling": "auto-trailing-slash",
    "not_found_handling": "404-page",
    "run_worker_first": ["/*", "!/_astro/*", "!/favicon.ico", "!/apple-touch-icon.png"],
  },
}
```

For HTML pages, the Worker adds a fresh nonce per request to the CSP and to every inline script,
so the scripts Cloudflare injects (bot detection, Web Analytics) can run. On any host but the
live one (`*.workers.dev`, preview URLs, local runs) everything it serves gets
`X-Robots-Tag: noindex`, so a preview never shows up in search as a copy of the site. `public/.assetsignore`
keeps the config and the Worker from being served as files (the kit adds its own deploy file):

```
.git
.assetsignore
wrangler.jsonc
worker.ts
```

### robots

```ts
robots: { disallow: ["/drafts/"], blockAiTraining: false }
```

Every crawler shares the `*` group, AI search crawlers included, so none is named just to be
allowed: a named group replaces `*` for that bot and would drop its Disallow lines.
`blockAiTraining: true` adds one group asking AI training crawlers (GPTBot, ClaudeBot,
Google-Extended, Applebot-Extended, CCBot, Meta-ExternalAgent) to stay out; search, AI search
included, is unaffected.

robots.txt is a request, not a lock. Cloudflare can block AI crawlers on its own (Security, Bots,
"Block AI bots", on by default for new domains since July 2025): check that setting at launch.

### sitemap

```ts
sitemap: {
  exclude: ["/styleguide/"];
}
```

Built from the pages themselves after the build: every page with a canonical URL and no
noindex, so a new page is listed and a noindex page left out without a list to keep. lastmod is
the page's `updated` date (passed to `Head`); pages without a real date get none, since Google
only trusts lastmod while it stays accurate.

A site with many pages of different kinds can split the sitemap by section, so Search Console
reports how many of each kind are indexed:

```ts
sitemap: {
  groups: { "/guides/": "guides", "/tools/": "tools" },
  index: "sitemap-index.xml", // the default
}
```

That writes `sitemap-guides.xml`, `sitemap-tools.xml`, `sitemap-pages.xml` (every page outside
the groups) and the index listing them, each entry with its newest lastmod. A page goes in the
group with the longest matching path, and a group with no pages is left out. robots.txt, the
`<link rel="sitemap">` tag and the QA crawler point to the index; submit the index in Search
Console. Without `groups` the site has one `/sitemap.xml`, as before.

### indexNow

```ts
indexNow: {
  key: "0123456789abcdef0123456789abcdef";
} // openssl rand -hex 16
```

The key is public by design; the kit serves it at `/<key>.txt`. After a deploy is live, the
deploy script submits only the pages whose content changed (Bing, Yandex, Naver, Seznam, Yep and
others; Google doesn't use IndexNow). On with no key, the build warns and the deploy skips it.

### llmsTxt

```ts
llmsTxt: { intro: "A paragraph about the business.", sections: { "/services/": "Services" } }
```

[llms.txt](https://llmstxt.org) for AI tools, built from the pages: the site's summary, then
each page's title and description under its section (the rest under "Pages"). Off by default:
no AI provider documents reading it, so it's for sites that want it. `Head` links to it.
Sections are listed in the order given, then "Pages". `exclude: ["/legal/"]` leaves out those
pages and everything under them.

### markdown

```ts
markdown: { collections: { posts: "/posts/" } },
```

`/posts/<id>.md` for each entry, as written, with links made absolute, images as their alt text
and the entry's FAQ at the end. Drafts (`draft: true`) get none. `Head` links the page to its
Markdown version, and llms.txt links to it instead of the page. Off by default: coding agents
and some AI tools use it; search engines don't need it.

### links

```ts
links: { ignore: ["/app/"] },
```

After the build, every `<a href>` on the site (and every link to the live domain) must point at
a page or file the build has. A link to `/about` when the page is `/about/`, or to a path that
`_redirects` sends elsewhere on the site, fails too: each costs visitors and crawlers a
redirect. `ignore` takes path prefixes served by something other than this build.

### redirects

Checks the site's `public/_redirects` after the build: every line `/from /to [status]` with a
status Cloudflare accepts, every target on the site built, no source listed twice, no loops, no
chains (`/a -> /b -> /c`: point `/a` at `/c`), and within Cloudflare's limits (2000 static and
100 dynamic rules, 1000 characters a line), past which it ignores the file. Rules with `*` or
`:placeholders` and targets on other domains are checked for format only.

`redirects: { ignore: ["/embed/"] }` leaves targets under those paths unchecked, for pages
published outside this build. Chains, loops and the format are still checked.

Migrating a site: export the old URLs, write one line per moved page, and let the build tell you
which targets don't exist yet. A redirect of a file the kit writes (`/sitemap.xml`,
`/robots.txt`...) always fails, even with this check off.

### icons

```ts
icons: { source: "src/assets/icon.svg", themeColor: "#0b3d2e", backgroundColor: "#ffffff" },
```

From one image (a square SVG, or a square PNG of 512px or more), the build writes
`favicon.ico`, `icon.svg` (SVG sources), `apple-touch-icon.png` (180px, on the background
colour, since iOS fills transparency with black), `icon-192.png`, `icon-512.png` and
`manifest.webmanifest`. `Head` links them and sets `theme-color`. `shortName` (up to 12
characters) is the name under a home-screen icon; default the site name. Exclude the files from
the Worker in `wrangler.jsonc` (`"!/favicon.ico"`, `"!/apple-touch-icon.png"`...). The icons are
written by the build only, so the dev server has none.

### securityTxt

```ts
securityTxt: { contact: ["mailto:security@example.com"], policy: "https://example.com/security/" },
```

[security.txt](https://securitytxt.org) tells anyone who finds a vulnerability where to report
it. The contact defaults to `mailto:` the site's email; with no email and no contact, the build
warns and writes none. Expires is a year from the build, as the standard requires.

### verification

```ts
verification: { google: "token-from-search-console", bing: "token-from-bing-webmaster-tools" },
```

The HTML-tag verification for Google Search Console and Bing Webmaster Tools. Prefer DNS
verification in Search Console where you control the domain; it survives a redesign.

## QA suite

The checks every site needs run against the built site in Cloudflare's own runtime (wrangler
with the real `_headers`, Worker and redirects), at a phone and a desktop width: every page,
404 included, gets a CSP with a fresh nonce per request; no page or form (hCaptcha loaded)
triggers a CSP violation; every kit form has an action and a hidden honeypot (and captcha CSP
when a captcha is set; skipped when a site has no form); and off the live host, everything is
noindex. Pages are found by crawling from the home page and reading the sitemap, plus the
`noindex` pages nothing links to.

```ts
// playwright.config.ts
import { qaConfig } from "@siratik/astro-kit/qa";
export default qaConfig();
```

```ts
// qa/kit.spec.ts
import { kitQa } from "@siratik/astro-kit/qa";
import { noindex, site } from "../src/site.ts";

kitQa({ origin: site.url, noindex });
```

A site's own checks go in more `qa/*.spec.ts` files next to it. Needs `@playwright/test` and
`wrangler`, and the site's `serve:dist` script.

## Head

An Astro integration can't add tags to a page's `<head>`, so the SEO tags are a component the
layout renders. It writes the title, description, robots, canonical, link previews, article
dates, the sitemap, llms.txt and Markdown links, and the JSON-LD graph (Organization, WebSite,
WebPage, breadcrumbs, and the page's own nodes).

```astro
---
// src/layouts/Base.astro
import Head from "@siratik/astro-kit/Head.astro";
import logo from "../assets/logo.png";
import share from "../assets/share.png";
---

<head>
  <Head {...Astro.props} {logo} defaultImage={share} />
  <link rel="icon" href="/favicon.png" />
</head>
```

| Prop                   | Notes                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `description` | The title gets " \| site name" unless it already has it, or would pass `site.titleMaxLength`                                                   |
| `titleWithName`        | `true`: the title always gets the site name; `false`: never. Left out, `site.titleMaxLength` decides                                           |
| `path`                 | The canonical path, with a trailing slash                                                                                                      |
| `logo`, `defaultImage` | The organisation's logo, and the link preview when a page has none                                                                             |
| `organization`         | Fields added to the organisation's JSON-LD, or put in place of the kit's: an address with no street, a logo at a fixed address                 |
| `defaultImageAlt`      | What the default preview shows; default the site name                                                                                          |
| `image`, `imageAlt`    | The page's own link preview, cropped to 1200x630                                                                                               |
| `ogType`               | `"website"` or `"article"`                                                                                                                     |
| `noindex`              | Out of search and the sitemap: 404s, confirmations                                                                                             |
| `crumbs`               | Breadcrumbs, home left out                                                                                                                     |
| `jsonLd`               | The page's own nodes, from `seo` (below)                                                                                                       |
| `published`, `updated` | Article dates; `updated` (else `published`) is the sitemap's lastmod                                                                           |
| `markdown`             | A Markdown version the site makes itself (`"/guides/a/b.md"`); wins over the `markdown` option                                                 |
| `imageBackground`      | A colour to flatten a transparent link preview onto                                                                                            |
| `viewport`             | The viewport meta's content, when the layout needs more than the default                                                                       |
| `speculation`          | `{ exclude?: ["/embed/"] }`: prerender same-site links on intent (off by default); downloads, new-tab and nofollow links are never prerendered |

Head writes `<meta charset>` and the viewport, so the layout shouldn't. The speculation rules are
an inline script, hashed into the CSP like any other; exclude paths whose pages have side effects
when they load.

## JSON-LD for pages

```astro
---
import { seo } from "@siratik/astro-kit/seo";
const jsonLd = [seo.articleLd({ path, title, description, published, updated })];
---
```

`seo` is set up with the site's options: `articleLd`, `serviceLd`, `faqLd`, `breadcrumbLd`,
`abs(path)` and `pageTitle(title)`. Every node links to the organisation by `@id`. Give FAQPage
only for questions shown on the page.

## Content fields

The fields `Head` and the Markdown versions read, to spread into a site's own collections:

```ts
// src/content.config.ts
import { articleFields } from "@siratik/astro-kit/content";

const posts = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/posts" }),
  schema: ({ image }) => z.object({ ...articleFields(image), category: z.string() }),
});
```

`title`, `description` (50 to 160 characters, no placeholder text), `published`, `updated`,
`image`, `imageAlt`, `draft` and `faq` (`{ question, answer }[]`).

## Forms

`Form` is shared plumbing only: it posts to the `action` you pass, adds a honeypot, and can
show a captcha widget. The kit does not choose the form product, the captcha product, or what
happens after submit (redirect, same-page message, …). That all lives in the site.

```astro
---
import Form from "@siratik/astro-kit/Form.astro";
---

<Form
  action="https://api.web3forms.com/submit"
  honeypot="botcheck"
  captcha={{ type: "hcaptcha", siteKey: "…" }}
  hidden={{ access_key: "…", subject: "New message", redirect: "https://example.com/thanks/" }}
>
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email" required />
  <button slot="submit" class="btn" type="submit">
    Send
  </button>
</Form>
```

| Prop       | Notes                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action`   | Required. Any endpoint the site uses                                                                                                                                                                                                                                                            |
| `hidden`   | Optional map of hidden fields that endpoint needs                                                                                                                                                                                                                                               |
| `captcha`  | Optional `{ type: "hcaptcha" \| "turnstile", siteKey, load?, theme? }`; omit for none. `load`: `"near"` (default) or `"interact"`, only once someone starts filling the form in. `theme`: `"light"`, `"dark"` or `"auto"` (the device's); a `data-theme` the site sets on the widget first wins |
| `honeypot` | Field name; default `botcheck`                                                                                                                                                                                                                                                                  |

Allow the CSP sources for whatever this site actually uses, e.g.
`headers: { thirdParties: ["hcaptcha", "web3forms"] }` or `turnstile`, via `kit()`. Captcha
scripts load only when the form is near the screen or in use (or, with `load: "interact"`, only in use).

## Deploy

Each site has a small wrapper, `scripts/deploy-site.sh`, listing the files its features make:

```sh
#!/bin/sh
# sh scripts/deploy-site.sh [--push]   (on the Mac, not in the container)
DEPLOY_REQUIRE="robots.txt _headers worker.ts sitemap.xml" \
  exec sh node_modules/@siratik/astro-kit/bin/deploy-site.sh "$@"
```

| Setting           | Default                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `DEPLOY_DIST`     | `dist`                                                                                       |
| `DEPLOY_BUILD`    | `docker compose run --rm --no-deps install pnpm -s build`                                    |
| `DEPLOY_REQUIRE`  | none (always required: `index.html 404.html wrangler.jsonc .assetsignore .siratik-deploy`)   |
| `DEPLOY_CHECKS`   | none: a command that must pass after the build, before anything is published                 |
| `DEPLOY_KEEP`     | none: top-level folders published another way, kept from the `site` branch                   |
| `DEPLOY_NODE`     | `docker compose run --rm --no-deps install node`: runs the headers rewrite for `DEPLOY_KEEP` |
| `DEPLOY_INDEXNOW` | `1`; `0` leaves IndexNow to be pinged by hand                                                |

Before publishing it runs `DEPLOY_CHECKS` (an accessibility suite, a placeholder check) and stops
if it fails.

`DEPLOY_KEEP` is for folders the site's build doesn't make, published by another script to the same
branch (embedded apps, say). Each one must already be on the branch, and the build must not make it,
or the deploy stops rather than delete it. They join the build before it's committed, and
`_headers` is rewritten over the whole folder in the container (`src/headers/cli.ts`, with the
options the build saved in `.siratik-headers.json`), so their pages get their own hashes under
`headers.paths`.

Without `--push` it builds and commits to the local `site` branch only. With `--push` it pushes,
then:

1. waits up to 5 minutes until the live site serves this build's stamp
   (`/deploy-version.txt`), and fails loudly if it doesn't: a failed Cloudflare build otherwise
   leaves the old site up without a word;
2. checks the live home page has the six security headers and a CSP nonce (when the build has
   `_headers`);
3. runs `bin/indexnow.sh` with the pages whose content changed, unless `DEPLOY_INDEXNOW=0`.

Cloudflare Workers Builds deploys each new commit on `site` (production branch `site`, no build
command).

### Publishing a kept folder

`bin/publish-folder.sh` publishes the folders `DEPLOY_KEEP` keeps: it puts one built folder on the
`site` branch as a top-level folder, replacing that folder whole, leaves the rest of the site as it
is, and rewrites `_headers` over everything the same way.

```sh
# sh scripts/release-embeds.sh [--push]   (on the Mac, once the folder is built)
exec sh node_modules/@siratik/astro-kit/bin/publish-folder.sh embed build/embed "$@"
```

The site must already be on the branch (published by `deploy-site.sh`). With `--push` it pushes
and waits for the live stamp as the deploy does; it never pings IndexNow. It checks the branch out
inside the repo, so the container can rewrite the headers there: gitignore `.siratik-site.*/`.

## Layout

| Folder                                                                                                                                          | What's there                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/index.ts`                                                                                                                                  | `kit()`: checks the options, adds each feature's routes and build steps  |
| `src/options.ts`                                                                                                                                | The options schema and defaults                                          |
| `src/build/`                                                                                                                                    | Reads the built pages once, for the sitemap, llms.txt and the CSP hashes |
| `src/headers/`                                                                                                                                  | The CSP and `_headers`, and the nonce Worker                             |
| `src/seo/`                                                                                                                                      | The JSON-LD builders, `seo`, and `Head.astro`                            |
| `src/robots/`, `src/sitemap/`, `src/llms/`, `src/markdown/`, `src/indexnow/`, `src/links/`, `src/redirects/`, `src/icons/`, `src/security-txt/` | One feature each: its generator or check, and its route where it has one |
| `src/qa/`                                                                                                                                       | The shared Playwright QA suite and its config                            |
| `src/content/`                                                                                                                                  | Shared collection fields                                                 |
| `src/forms/`                                                                                                                                    | `Form.astro` (endpoint-agnostic shell)                                   |
| `bin/`                                                                                                                                          | `deploy-site.sh`, `publish-folder.sh` and `indexnow.sh`, run on the Mac  |

A feature's logic is a plain function with no Astro imports, so it's tested on its own; its route
or build step is a thin layer over it.

## Developing the kit

Edit it in the working copy (the repo root is the starter site, which uses this folder through
the pnpm workspace), so every change shows up in a real site straight away. From the root:

```sh
docker compose up -d                          # the starter site, running the kit source
docker compose run --rm install pnpm test:kit # the kit's type check and unit tests
docker compose run --rm qa                    # the starter's QA suite, kit included
```

In the workspace the starter runs the TypeScript source, so there's no build step while
developing. The npm package is compiled: `pnpm build` writes `dist/` (JavaScript and type
declarations, plus the `.astro` components and the Worker as source), and `publishConfig` points
the published exports there. To check the package as npm will ship it (packs it, installs it in
a copy of the starter outside the workspace, builds and type-checks that):

```sh
docker compose run --rm install sh scripts/pack-check.sh
```

## Releasing

Versions follow the commit types: `feat` is a minor release, `fix`/`perf`/`refactor` a patch,
and `!` or `BREAKING CHANGE:` a major one (a minor one while the version is 0.x).

1. From the root: `docker compose run --rm qa pnpm verify`, then the pack check above
2. Set `version` in this `package.json`; date its `CHANGELOG.md` entry (`## 0.2.0 (2026-12-07)`)
3. Commit `chore: release v0.2.0`, tag `v0.2.0`, push the commit and the tag
4. The Release workflow (`.github/workflows/release.yml`) checks the tag matches the version,
   runs the checks and the pack check, publishes to npm with provenance and creates the GitHub
   release from the changelog entry
5. Update the kit in each site, run its QA suite, deploy

Publishing uses the org's `NPM_TOKEN` Actions secret, like the org's other packages. The kit has
its own workflow rather than the org's `npm-package-release.yml`, which expects an npm package at
the repo root.
