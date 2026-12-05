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
#   DEPLOY_REQUIRE   more files the build must contain, space-separated (default: none)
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
# The files every site needs on Cloudflare: pages, the headers and the Worker with its config.
required="index.html 404.html robots.txt _headers wrangler.jsonc .assetsignore worker.ts ${DEPLOY_REQUIRE:-}"

echo "Building the site (container)…"
sh -c "$build" >/dev/null
for f in $required; do
  [ -s "$dist/$f" ] || { echo "Build is missing $f; not publishing." >&2; exit 1; }
done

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
if git -C "$wt" diff --cached --quiet; then
  echo "The built site hasn't changed; nothing to publish."
  exit 0
fi
git -C "$wt" commit -q -m "chore: publish site from $branch $src$note"
echo "Committed to the local site branch: $(git -C "$wt" log -1 --format='%h %s')"

if [ "${1:-}" = "--push" ]; then
  git -C "$wt" push -u origin site
  echo "Pushed. Cloudflare deploys it in a minute or so."
else
  echo "Not pushed. To go live: sh scripts/deploy-site.sh --push  (or: git push origin site)"
fi
