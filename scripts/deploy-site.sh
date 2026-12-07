#!/bin/sh
# Builds the site in Docker and publishes it to the `site` branch, which Cloudflare serves.
#   sh scripts/deploy-site.sh           build, check, commit to the local `site` branch
#   sh scripts/deploy-site.sh --push    ...and push it, which puts it live
# Run it on the Mac, not inside the container. The work is done by the kit's script.
set -eu
cd "$(git rev-parse --show-toplevel)"

# Placeholders from the starter that must never go live.
if grep -q '"https://example.com"' src/site.ts; then
  echo "src/site.ts still has the starter's URL (https://example.com); set the real domain." >&2
  exit 1
fi
if grep -q '00000000-0000-0000-0000-000000000000' src/site.ts; then
  echo "src/site.ts still has the placeholder Web3Forms access key; set the real one." >&2
  exit 1
fi

DEPLOY_REQUIRE="robots.txt _headers worker.ts sitemap.xml llms.txt _redirects" \
  exec sh node_modules/@siratik/astro-kit/bin/deploy-site.sh "$@"
