#!/bin/sh
# Builds the site on this machine and publishes it to the `site` branch, which Cloudflare
# Workers serves as static assets (no build on Cloudflare; see the site's public/wrangler.jsonc).
# The branch holds only the built files, with no history shared with main.
#
# Run it on the Mac (it uses Docker for the build), never inside the container. Sites call it
# from their own scripts/deploy-site.sh:
#   sh scripts/deploy-site.sh           build, check, commit to the local `site` branch
#   sh scripts/deploy-site.sh --push    ...and push it, which puts it live
#
# Settings (environment, all optional):
#   DEPLOY_DIST      built site folder, relative to the repo root      (default: dist)
#   DEPLOY_BUILD     build command                                     (default: Docker Compose
#                    `install` service running `pnpm -s build`)
#   DEPLOY_REQUIRE   more files the build must contain, space-separated (default: none),
#                    for the features the site has on: "robots.txt _headers worker.ts sitemap.xml"
#
# With --push it then waits until Cloudflare serves this build, checks the live security headers
# (when the build has _headers), and pings IndexNow with the pages that changed.
set -eu

if [ -f /.dockerenv ]; then
  echo "Run this on the Mac, not inside the container: it builds with Docker and commits with git." >&2
  exit 1
fi

case "${1:-}" in
  "" | --push) ;;
  *) echo "Usage: deploy-site.sh [--push]" >&2; exit 2 ;;
esac

root=$(git rev-parse --show-toplevel)
cd "$root"

dist=${DEPLOY_DIST:-dist}
build=${DEPLOY_BUILD:-docker compose run --rm --no-deps install pnpm -s build}
# The files every site needs on Cloudflare, and the kit's deploy file (the live URL and the
# IndexNow key), which kit() writes.
required="index.html 404.html wrangler.jsonc .assetsignore .siratik-deploy ${DEPLOY_REQUIRE:-}"

echo "Building the site (container)…"
sh -c "$build" >/dev/null
for f in $required; do
  [ -s "$dist/$f" ] || { echo "Build is missing $f; not publishing." >&2; exit 1; }
done
site_url=$(sed -n 's/^url=//p' "$dist/.siratik-deploy")
indexnow_key=$(sed -n 's/^indexnow_key=//p' "$dist/.siratik-deploy")
has_headers=""
[ ! -s "$dist/_headers" ] || has_headers=1

src=$(git rev-parse --short HEAD)
branch=$(git rev-parse --abbrev-ref HEAD)
note=""
[ -z "$(git status --porcelain)" ] || note=" (with uncommitted changes)"

wt=$(mktemp -d)
cleanup() { git worktree remove --force "$wt" >/dev/null 2>&1 || rm -rf "$wt"; }
trap cleanup EXIT

if git show-ref --verify --quiet refs/heads/site; then
  git worktree add -q "$wt" site
elif git ls-remote --exit-code --heads origin site >/dev/null 2>&1; then
  git fetch -q origin site
  git worktree add -q -b site "$wt" origin/site
else
  git worktree add -q --orphan -b site "$wt"
fi

# Replace everything with the new build.
find "$wt" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$dist"/. "$wt"/
git -C "$wt" add -A
if git -C "$wt" diff --cached --quiet -- . ':!deploy-version.txt'; then
  echo "The built site hasn't changed; nothing to publish."
  exit 0
fi
# A stamp unique to this publish: after pushing, the live site must serve it, which proves
# Cloudflare deployed this build (a failed Cloudflare build leaves the old site up silently).
stamp="$src $(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf '%s\n' "$stamp" > "$wt/deploy-version.txt"
git -C "$wt" add deploy-version.txt
git -C "$wt" commit -q -m "chore: publish site from $branch $src$note"
echo "Committed to the local site branch: $(git -C "$wt" log -1 --format='%h %s')"

if [ "${1:-}" = "--push" ]; then
  git -C "$wt" push -u origin site
  echo "Pushed. Waiting for Cloudflare to deploy it to ${site_url}…"
  live=""
  for _ in $(seq 1 30); do
    live=$(curl -fsS "${site_url}/deploy-version.txt?$(date +%s)" 2>/dev/null || true)
    [ "$live" = "$stamp" ] && break
    sleep 10
  done
  if [ "$live" != "$stamp" ]; then
    echo "Cloudflare hasn't deployed this build after 5 minutes; ${site_url} still serves: ${live:-no stamp}." >&2
    echo "Check the Worker's build log in the Cloudflare dashboard. IndexNow not pinged." >&2
    exit 1
  fi
  echo "Live on ${site_url}."

  if [ -n "$has_headers" ]; then
    live_headers=$(curl -fsSI "${site_url}/?$(date +%s)" | tr -d '\r')
    missing=""
    for h in content-security-policy strict-transport-security x-content-type-options \
      x-frame-options referrer-policy permissions-policy; do
      printf '%s\n' "$live_headers" | grep -qi "^$h:" || missing="$missing $h"
    done
    printf '%s\n' "$live_headers" | grep -i '^content-security-policy:' | grep -q "'nonce-" ||
      missing="$missing (no CSP nonce: is the Worker running?)"
    if [ -n "$missing" ]; then
      echo "The live home page is missing security headers:$missing. IndexNow not pinged." >&2
      exit 1
    fi
    echo "Security headers are live."
  fi

  # Only pages whose content changed; a failed ping doesn't undo a live deploy.
  sh "$(dirname "$0")/indexnow.sh" "$wt" "$site_url" "$indexnow_key" ||
    echo "IndexNow ping failed; the site is live anyway." >&2
else
  echo "Not pushed. To go live: sh scripts/deploy-site.sh --push  (or: git push origin site)"
fi
