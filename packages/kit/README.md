# @builtnorth/astro-kit

Shared plumbing for Built North's Astro sites, which are static builds served by Cloudflare
Workers. Fix something here once, release it, and every site picks it up when it bumps the
version. Sites own their design. The kit holds behaviour only, with no styles.

| Module               | What it does                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `securityHeaders()`  | Astro integration: writes `dist/_headers` (strict CSP with inline-script hashes) and copies the nonce Worker. |
| `headersFile()`      | The same `_headers` text as a plain function, for sites that need extra blocks.                               |
| `worker.ts`          | Cloudflare Worker that adds a per-request CSP nonce to HTML pages (for scripts Cloudflare injects).           |
| `Web3Form.astro`     | Web3Forms form shell: hidden fields, same-domain redirect, honeypot, lazy hCaptcha.                           |
| `createSeo()`        | JSON-LD builders (Organization, WebSite, WebPage, Breadcrumbs, Article, Service, FAQ) and title helpers.      |
| `bin/deploy-site.sh` | Builds in Docker and commits the build to the orphan `site` branch that Cloudflare serves.                    |

The [astro-starter](https://github.com/builtnorth/astro-starter) has all of this wired up.
Start new sites from it.

## Install

The kit lives in the `builtnorth/astro-kit` working copy, next to the starter site that runs it
from source. Sites install a release tag from GitHub (no npm registry, no token):

```json
"dependencies": {
  "@builtnorth/astro-kit": "github:builtnorth/astro-kit#v0.1.0&path:packages/kit"
}
```

To update, change the tag and run `docker compose run --rm install pnpm install`. Read
[CHANGELOG.md](CHANGELOG.md) first: a major version can need changes in the site.

## Security headers

```ts
// astro.config.ts
import { securityHeaders } from "@builtnorth/astro-kit";

export default defineConfig({
  integrations: [
    securityHeaders({
      // Only what the site's pages use. Each adds just its own CSP sources.
      thirdParties: ["cloudflare-analytics", "hcaptcha", "web3forms"],
      // Anything else, per directive:
      sources: { "frame-src": ["https://www.youtube-nocookie.com"] },
    }),
  ],
});
```

Third parties: `cloudflare-analytics`, `hcaptcha`, `calendly`, `web3forms`. Add a new preset
here, not in a site, when a second site needs it.

The build fails rather than writing a broken policy if:

- a source contains anything that could break out of the policy (spaces, `;`, quotes)
- the CSP line reaches 2000 characters (Cloudflare silently drops longer lines, which would
  remove the whole policy). Fewer inline scripts means fewer hashes.

### The Worker

The integration copies `worker.ts` into `dist/`. The site's `public/wrangler.jsonc` points at it
and keeps hashed files away from it:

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

`public/.assetsignore` keeps the config and the Worker from being served as files:

```
.git
.assetsignore
wrangler.jsonc
worker.ts
```

## SEO

```ts
// src/lib/seo.ts
import { createSeo } from "@builtnorth/astro-kit/seo";
import { site } from "../site.ts";

export const seo = createSeo(site); // { name, url, description, email?, social? }
```

```astro
---
// src/layouts/Base.astro
import { ldJson } from "@builtnorth/astro-kit/seo";
import { seo } from "../lib/seo.ts";

const graph = [
  seo.organizationLd({ logoUrl, type: "ProfessionalService" }),
  seo.websiteLd(),
  seo.webPageLd({ path, title: seo.pageTitle(title), description }),
];
---

<title>{seo.pageTitle(title)}</title>
<link rel="canonical" href={seo.abs(path)} />
<script type="application/ld+json" set:html={ldJson(graph)} />
```

`ldJson` escapes `<` so page content can't close the script tag. JSON-LD blocks are skipped by
the CSP hashing, which is correct: they don't run.

## Forms (Web3Forms)

`Web3Form` posts to Web3Forms (free plan) and brings what every form needs: the hidden
fields, a same-domain redirect, a honeypot, and hCaptcha loaded only when the form is near the
screen or in use. The site supplies the fields and the button, styled its own way.

```astro
---
import Web3Form from "@builtnorth/astro-kit/Web3Form.astro";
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

- Turn on `thirdParties: ["hcaptcha", "web3forms"]` in `securityHeaders()`.
- In the Web3Forms dashboard, turn on hCaptcha for the access key. Free plans must use the
  shared site key, which is the default.
- The build fails if `redirect` leaves the site (the free plan only redirects within the site,
  and an outside URL would be an open redirect) or a key isn't a key.
- Field names become the labels in the email. The free plan has no file uploads.
- Test every form in a real browser before launch: Web3Forms refuses server-side test calls on
  the free plan.

## Deploy

Each site has a small wrapper, `scripts/deploy-site.sh`:

```sh
#!/bin/sh
# sh scripts/deploy-site.sh [--push]   (on the Mac, not in the container)
DEPLOY_REQUIRE="sitemap-index.xml llms.txt" \
  exec sh node_modules/@builtnorth/astro-kit/bin/deploy-site.sh "$@"
```

| Setting          | Default                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| `DEPLOY_DIST`    | `dist`                                                                                                   |
| `DEPLOY_BUILD`   | `docker compose run --rm --no-deps install pnpm -s build`                                                |
| `DEPLOY_REQUIRE` | none (always required: `index.html 404.html robots.txt _headers wrangler.jsonc .assetsignore worker.ts`) |

Without `--push` it only commits to the local `site` branch. Cloudflare Workers Builds deploys
each new commit on `site` (production branch `site`, no build command).

## Developing the kit

Edit it in the working copy (the repo root is the starter site, which uses this folder through
the pnpm workspace), so every change shows up in a real site straight away. From the root:

```sh
docker compose up -d                          # the starter site, running the kit source
docker compose run --rm install pnpm test:kit # the kit's type check and unit tests
docker compose run --rm qa                    # the starter's QA suite, kit included
```

The kit ships TypeScript source; Astro compiles it, so there's no build step.

## Releasing

Versions follow the commit types: `feat` is a minor release, `fix`/`perf`/`refactor` a patch,
and `!` or `BREAKING CHANGE:` a major one.

1. From the root: `docker compose run --rm install pnpm verify`
2. Set `version` in this `package.json`, add the entry to `CHANGELOG.md`
3. Commit `chore: release v0.2.0`, tag `v0.2.0`, push the commit and the tag
4. Create the GitHub release from the tag, with the changelog entry as notes
5. Bump the tag in each site, run its QA suite, deploy
