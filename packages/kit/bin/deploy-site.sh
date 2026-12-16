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
#   DEPLOY_CHECKS    a command that must pass after the build, before anything is published
#                    (default: none), like "sh scripts/check-placeholders.sh && pnpm test:a11y"
#   DEPLOY_KEEP      folders published another way that this deploy keeps from the `site`
#                    branch, space-separated (default: none), like "embed". Each must already be
#                    on the branch, and the build must not make it. The security headers are
#                    rewritten over the whole folder, so their pages get their own hashes.
#   DEPLOY_NODE      how to run Node for that rewrite (default: Docker Compose `install`)
#   DEPLOY_INDEXNOW  0 to leave IndexNow to be pinged by hand (default: 1)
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
# shellcheck source=lib/site-branch.sh
. "$(dirname "$0")/lib/site-branch.sh"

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
if [ -n "${DEPLOY_CHECKS:-}" ]; then
  echo "Running the pre-publish checks…"
  sh -c "$DEPLOY_CHECKS" || { echo "A pre-publish check failed; not publishing." >&2; exit 1; }
fi
keep=${DEPLOY_KEEP:-}
for f in $keep; do
  case "$f" in
    "" | *..* | /* | */*) echo "DEPLOY_KEEP: \"$f\" must be a top-level folder name." >&2; exit 2 ;;
  esac
  [ ! -e "$dist/$f" ] || {
    echo "The build has $f/, which this deploy keeps from the site branch; not publishing." >&2
    exit 1
  }
done
site_url=$(sed -n 's/^url=//p' "$dist/.siratik-deploy")
indexnow_key=$(sed -n 's/^indexnow_key=//p' "$dist/.siratik-deploy")
has_headers=""
[ ! -s "$dist/_headers" ] || has_headers=1

cleanup() {
  sb_close
  for f in $keep; do rm -rf "${dist:?}/$f"; done
}
trap cleanup EXIT
sb_open

# Kept folders join the build first, so the headers can be written over everything.
for f in $keep; do
  [ -d "$sb_wt/$f" ] || {
    echo "The site branch has no $f/ to keep (DEPLOY_KEEP); not publishing." >&2
    exit 1
  }
  cp -R "$sb_wt/$f" "$dist/$f"
done
if [ -n "$keep" ] && [ -n "$has_headers" ]; then
  sb_headers "$dist"
fi

# Replace everything with the new build.
find "$sb_wt" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R "$dist"/. "$sb_wt"/
sb_commit "publish site" || exit 0

if [ "${1:-}" = "--push" ]; then
  sb_push_wait "$site_url" || { echo "IndexNow not pinged." >&2; exit 1; }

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
  if [ "${DEPLOY_INDEXNOW:-1}" = "0" ]; then
    echo "IndexNow not pinged (DEPLOY_INDEXNOW=0). To ping it:"
    echo "  sh $(dirname "$0")/indexnow.sh <site-branch-checkout> $site_url <key> <from> <to>"
  else
    sh "$(dirname "$0")/indexnow.sh" "$sb_wt" "$site_url" "$indexnow_key" ||
      echo "IndexNow ping failed; the site is live anyway." >&2
  fi
else
  echo "Not pushed. To go live: sh scripts/deploy-site.sh --push  (or: git push origin site)"
fi
