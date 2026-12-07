# astro-kit

The working copy for Built North's Astro sites. All edits to the shared code happen here, and
releases are made from here. The repo is also the starter site, which runs the kit from source.

| Folder                                    | What's there                                                                                                                                                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/kit/`](packages/kit/README.md) | `@siratik/astro-kit`: one `kit()` integration with security headers, SEO head tags, robots.txt, sitemap, IndexNow, opt-in llms.txt and Markdown versions; a provider-agnostic `Form`; the deploy script. Sites install releases. |
| `src/`, `public/`                         | The starter site: layout, header, footer, card, sample pages, a posts collection, contact form, 404 and confirmation pages.                                                                                                      |
| `qa/`                                     | The QA suite, run before anything is called done (see [qa/README.md](qa/README.md)).                                                                                                                                             |
| `scripts/`                                | `new-site.sh` (start a site from this copy), `deploy-site.sh` (publish to Cloudflare).                                                                                                                                           |
| `AGENTS.md`                               | The rules every agent follows, here and in every site started from here.                                                                                                                                                         |

## Commands

Everything runs in Docker; nothing needs Node or pnpm on the Mac.

| Command                                         | What it does                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| `docker compose up -d`                          | Dev server: https://astro-kit.orb.local or http://127.0.0.1:4321 |
| `docker compose run --rm install pnpm build`    | Build to `dist/`                                                 |
| `docker compose run --rm install pnpm test:kit` | The kit's type check and unit tests                              |
| `docker compose run --rm qa`                    | Build, then the QA suite against Cloudflare's local runtime      |
| `docker compose run --rm qa pnpm verify`        | Everything: types, lint, format, kit tests, QA                   |
| `sh scripts/new-site.sh <folder> <name>`        | Start a new site (on the Mac)                                    |
| `sh scripts/deploy-site.sh [--push]`            | Build and publish to the `site` branch (on the Mac; sites only)  |

## Starting a new site

1. Release the kit if it has unreleased changes (see [packages/kit/README.md](packages/kit/README.md#releasing)).
2. `sh scripts/new-site.sh ../my-site my-site`. This copies the last commit without
   `packages/kit`, and pins the kit to its release tag.
3. In the new folder:
   - `src/site.ts`: name, URL, description, email, menus, the Web3Forms access key
   - `astro.config.ts`: the kit's features for this site, and an IndexNow key
     (`openssl rand -hex 16`)
   - `src/styles/tokens.css`: the site's colours and fonts (keep body text at 5:1 or more)
   - `public/` icons and `src/assets/` logo and share image (the starter's are placeholders)
   - `compose.yaml`: a free port instead of 4321
4. `docker compose run --rm install pnpm install`, then `docker compose up -d`.
5. Add the site to the dev proxy (`infrastructure/dev-proxy/sites.yaml`, then reload).
6. Create the GitHub repo, commit and push `main`.

`scripts/deploy-site.sh` refuses to publish while `src/site.ts` still has the starter's URL or
form key.

Each new site's README (from `scripts/site-README.md`) has the commands and the launch checklist.
