# SITE_NAME

Started from the [astro-kit](https://github.com/builtnorth/astro-kit) working copy. Shared
plumbing (security headers, SEO head tags, robots.txt, sitemap, IndexNow, the shared `Form`
shell, the deploy script) comes from `@siratik/astro-kit`, pinned in `package.json` and set up
with `kit()` in `astro.config.ts`. Which form endpoint a site uses is that site's code. Fix
shared things in the
working copy and release them; don't patch them here. The rules for agents are in
[AGENTS.md](AGENTS.md).

## Commands

Everything runs in Docker; nothing needs Node or pnpm on the Mac.

| Command                                      | What it does                                                |
| -------------------------------------------- | ----------------------------------------------------------- |
| `docker compose up -d`                       | Dev server: https://SITE_NAME.orb.local                     |
| `docker compose run --rm install pnpm build` | Build to `dist/`                                            |
| `docker compose run --rm qa`                 | Build, then the QA suite against Cloudflare's local runtime |
| `docker compose run --rm qa pnpm verify`     | Everything: types, lint, format, QA                         |
| `sh scripts/deploy-site.sh [--push]`         | Build and publish to the `site` branch (on the Mac)         |

To update the kit: read its CHANGELOG, run
`docker compose run --rm install pnpm update @siratik/astro-kit`, then the QA suite.

## Launch checklist

1. `sh scripts/deploy-site.sh --push` puts the build on the `site` branch.
2. Cloudflare: Workers & Pages, Create, Import a repository. The Cloudflare GitHub app needs
   access to the repo; for `builtnorth` repos, install it on the org with selected repos.
   Production branch `site`, no build command (Settings, Build, Branch control). A new commit
   on `site` deploys; there's no deploy button.
3. DNS: add the domain to Cloudflare. Keep MX and TXT records, delete the old A records, then
   switch the nameservers at the registrar.
4. When the domain shows Active: Worker, Settings, Domains & Routes, add the root and `www`
   custom domains.
5. Rules, Redirect Rules: the "Redirect from WWW to Root" template, 301, preserving the query
   string.
6. If the old site still shows on the local network, it's the AdGuard cache (it keeps old NS
   records for up to an hour): clear it in AdGuard (Settings, DNS settings, Clear cache), or
   wait.
7. Test every form in a real browser: the email arrives, success UX works, the captcha shows
   if you use one.
8. Check SPF, DKIM and DMARC records exist for the domain's email.
9. Security, Bots: check "Block AI bots" (on by default for new domains) and which crawlers it
   blocks; robots.txt can't let in a crawler Cloudflare blocks.
10. Add the site to Google Search Console and Bing Webmaster Tools (DNS verification, or
    `verification` in `kit()`), and submit `/sitemap.xml` to both. Later deploys ping IndexNow
    (Bing and others) by themselves.
