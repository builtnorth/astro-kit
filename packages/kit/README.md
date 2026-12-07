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

| Option     | Default | What it does                                                                                    |
| ---------- | ------- | ----------------------------------------------------------------------------------------------- |
| `site`     | needed  | Name, live URL, description, email, profiles: used by every feature                             |
| `headers`  | on      | `_headers` with a strict CSP (inline-script hashes) and security headers, plus the nonce Worker |
| `robots`   | on      | `/robots.txt`: one group for every crawler, the sitemap line                                    |
| `sitemap`  | on      | `/sitemap.xml` from the built pages, with each page's own last change as lastmod                |
| `indexNow` | on      | After a deploy, the deploy script tells IndexNow which pages changed. Needs `{ key }`           |
| `llmsTxt`  | off     | `/llms.txt` from the built pages, grouped by section                                            |
| `markdown` | off     | A Markdown version of each entry of the named collections, linked from its page                 |

### site

| Key                | Default          | Notes                                                        |
| ------------------ | ---------------- | ------------------------------------------------------------ |
| `name`             | needed           | Ends every page title: "About \| Example"                    |
| `url`              | needed           | The live origin, no path or trailing slash. Never a dev host |
| `description`      | needed           | The organisation's description, and llms.txt's summary       |
| `email`            | none             | On the organisation's JSON-LD and in llms.txt                |
| `social`           | `[]`             | `{ label?, href }`: the organisation's sameAs                |
| `language`         | `"en-US"`        | inLanguage and og:locale                                     |
| `organizationType` | `"Organization"` | `"ProfessionalService"`, `"LocalBusiness"`...                |

### headers

```ts
headers: {
  // Only what the site's pages use. Each adds just its own CSP sources.
  thirdParties: ["cloudflare-analytics", "hcaptcha", "web3forms"],
  // Anything else, per directive:
  sources: { "frame-src": ["https://www.youtube-nocookie.com"] },
}
```

Third parties: `cloudflare-analytics`, `hcaptcha`, `calendly`, `web3forms`. Add a new one to
`src/headers/headers.ts`, not in a site, when a second site needs it.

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
    "run_worker_first": ["/*", "!/_astro/*", "!/favicon.png"],
  },
}
```

For HTML pages, the Worker adds a fresh nonce per request to the CSP and to every inline script,
so the scripts Cloudflare injects (bot detection, Web Analytics) can run. `public/.assetsignore`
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

### markdown

```ts
markdown: {
  collections: {
    posts: "/posts/";
  }
}
```

`/posts/<id>.md` for each entry, as written, with links made absolute, images as their alt text
and the entry's FAQ at the end. Drafts (`draft: true`) get none. `Head` links the page to its
Markdown version, and llms.txt links to it instead of the page. Off by default: coding agents
and some AI tools use it; search engines don't need it.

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

| Prop                   | Notes                                                                |
| ---------------------- | -------------------------------------------------------------------- |
| `title`, `description` | The title gets " \| site name" unless it already has it              |
| `path`                 | The canonical path, with a trailing slash                            |
| `logo`, `defaultImage` | The organisation's logo, and the link preview when a page has none   |
| `image`, `imageAlt`    | The page's own link preview, cropped to 1200x630                     |
| `ogType`               | `"website"` or `"article"`                                           |
| `noindex`              | Out of search and the sitemap: 404s, confirmations                   |
| `crumbs`               | Breadcrumbs, home left out                                           |
| `jsonLd`               | The page's own nodes, from `seo` (below)                             |
| `published`, `updated` | Article dates; `updated` (else `published`) is the sitemap's lastmod |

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

## Forms (Web3Forms)

`Web3Form` posts to Web3Forms (free plan) and brings what every form needs: the hidden
fields, a same-domain redirect, a honeypot, and hCaptcha loaded only when the form is near the
screen or in use. The site supplies the fields and the button, styled its own way.

```astro
---
import Web3Form from "@siratik/astro-kit/Web3Form.astro";
import { site } from "../site.ts";
---

<Web3Form accessKey={site.forms.accessKey} redirect="/contact/thanks/" subject="New message">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email" required />
  <button slot="submit" class="btn" type="submit">
    Send
  </button>
</Web3Form>
```

- Turn on `headers: { thirdParties: ["hcaptcha", "web3forms"] }`.
- In the Web3Forms dashboard, turn on hCaptcha for the access key. Free plans must use the
  shared site key, which is the default.
- The build fails if `redirect` leaves the site (the free plan only redirects within the site,
  and an outside URL would be an open redirect) or a key isn't a key.
- Field names become the labels in the email. The free plan has no file uploads.
- Test every form in a real browser before launch: Web3Forms refuses server-side test calls on
  the free plan.

## Deploy

Each site has a small wrapper, `scripts/deploy-site.sh`, listing the files its features make:

```sh
#!/bin/sh
# sh scripts/deploy-site.sh [--push]   (on the Mac, not in the container)
DEPLOY_REQUIRE="robots.txt _headers worker.ts sitemap.xml" \
  exec sh node_modules/@siratik/astro-kit/bin/deploy-site.sh "$@"
```

| Setting          | Default                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `DEPLOY_DIST`    | `dist`                                                                                     |
| `DEPLOY_BUILD`   | `docker compose run --rm --no-deps install pnpm -s build`                                  |
| `DEPLOY_REQUIRE` | none (always required: `index.html 404.html wrangler.jsonc .assetsignore .siratik-deploy`) |

Without `--push` it builds and commits to the local `site` branch only. With `--push` it pushes,
then:

1. waits up to 5 minutes until the live site serves this build's stamp
   (`/deploy-version.txt`), and fails loudly if it doesn't: a failed Cloudflare build otherwise
   leaves the old site up without a word;
2. checks the live home page has the six security headers and a CSP nonce (when the build has
   `_headers`);
3. runs `bin/indexnow.sh` with the pages whose content changed.

Cloudflare Workers Builds deploys each new commit on `site` (production branch `site`, no build
command).

## Layout

| Folder                                                                       | What's there                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/index.ts`                                                               | `kit()`: checks the options, adds each feature's routes and build steps  |
| `src/options.ts`                                                             | The options schema and defaults                                          |
| `src/build/`                                                                 | Reads the built pages once, for the sitemap, llms.txt and the CSP hashes |
| `src/headers/`                                                               | The CSP and `_headers`, and the nonce Worker                             |
| `src/seo/`                                                                   | The JSON-LD builders, `seo`, and `Head.astro`                            |
| `src/robots/`, `src/sitemap/`, `src/llms/`, `src/markdown/`, `src/indexnow/` | One feature each: its generator, and its route where it has one          |
| `src/content/`                                                               | Shared collection fields                                                 |
| `src/forms/`                                                                 | `Web3Form.astro`                                                         |
| `bin/`                                                                       | `deploy-site.sh` and `indexnow.sh`, run on the Mac                       |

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

Publishing uses npm trusted publishing, so there's no npm token anywhere. Set up once: on
npmjs.com, the package's Settings, Trusted Publisher, GitHub Actions: organisation `builtnorth`,
repository `astro-kit`, workflow `release.yml`, environment `npm`. In the repo's GitHub settings,
Environments, `npm`: add yourself as a required reviewer, so every publish waits for approval.
