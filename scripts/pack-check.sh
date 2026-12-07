#!/bin/sh
# Checks the kit as npm will ship it: packs it, installs the tarball in a copy of the starter
# outside the workspace, builds that copy and checks the kit's files are in the build.
#   docker compose run --rm install sh scripts/pack-check.sh
set -eu

root=$(pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

(cd packages/kit && pnpm pack --pack-destination "$work" >/dev/null)
tarball=$(ls "$work"/*.tgz)

mkdir "$work/site"
tar -C "$root" -cf - --exclude=./node_modules --exclude=./packages --exclude=./dist \
  --exclude=./.astro --exclude=./qa-report --exclude=./test-results --exclude=./.git . |
  tar -C "$work/site" -xf -
cd "$work/site"
sed -i -e "s|\"@siratik/astro-kit\": \"workspace:\*\"|\"@siratik/astro-kit\": \"file:$tarball\"|" \
  -e '/"test:kit":/d' -e 's| \&\& pnpm test:kit||' package.json
sed -i -e '/^# The working copy/d' -e '/^packages:$/d' -e '/^  - packages\/\*$/d' pnpm-workspace.yaml
rm -f pnpm-lock.yaml scripts/pack-check.sh

pnpm install --silent
pnpm -s build

for f in index.html robots.txt sitemap.xml llms.txt _headers worker.ts .siratik-deploy posts/welcome.md; do
  [ -e "dist/$f" ] || { echo "pack-check: dist/$f is missing" >&2; exit 1; }
done
grep -q 'application/ld+json' dist/index.html || { echo "pack-check: no JSON-LD in index.html" >&2; exit 1; }
pnpm -s exec astro check >/dev/null
echo "pack-check: $(basename "$tarball") installs, builds and type-checks"
