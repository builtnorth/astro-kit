#!/bin/sh
# Starts a new site from this working copy: copies the starter (the last commit, not local
# changes) without packages/kit, and installs the kit's current version from npm instead.
#   sh scripts/new-site.sh ../dan-northern-site dan-northern
# Run it on the Mac. Then follow "Starting a new site" in README.md.
set -eu

target=${1:-}
name=${2:-}
case "$name" in
  "" | *[!a-z0-9-]*) echo "Usage: new-site.sh <folder> <name>  (name: lowercase letters, digits, dashes)" >&2; exit 2 ;;
esac
[ ! -e "$target" ] || { echo "$target already exists." >&2; exit 1; }

root=$(git rev-parse --show-toplevel)
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$root/packages/kit/package.json")
[ -n "$version" ] || { echo "Can't read the kit version from packages/kit/package.json." >&2; exit 1; }
if ! curl -fsS -o /dev/null "https://registry.npmjs.org/@siratik%2fastro-kit/$version"; then
  echo "Warning: @siratik/astro-kit $version isn't on npm yet; the new site can't install the kit until it's released." >&2
fi

mkdir -p "$target"
git -C "$root" archive HEAD | tar -x -C "$target"
cd "$target"
sed "s/SITE_NAME/$name/g" scripts/site-README.md > README.md
rm -rf packages pnpm-lock.yaml scripts/new-site.sh scripts/site-README.md scripts/pack-check.sh \
  .github/workflows/release.yml

# The kit from npm, not the workspace.
sed -i '' \
  -e "s|\"name\": \"astro-kit-working-copy\"|\"name\": \"$name\"|" \
  -e "s|\"@siratik/astro-kit\": \"workspace:\*\"|\"@siratik/astro-kit\": \"^$version\"|" \
  -e '/"test:kit":/d' \
  -e 's| \&\& pnpm test:kit||' \
  package.json
sed -i '' -e '/^# The working copy/d' -e '/^packages:$/d' -e '/^  - packages\/\*$/d' pnpm-workspace.yaml
sed -i '' -e "s|^name: astro-kit$|name: $name|" -e "s|astro-kit.orb.local|$name.orb.local|g" compose.yaml
sed -i '' -e "s|\"name\": \"astro-starter\"|\"name\": \"$name\"|" public/wrangler.jsonc

git init -q -b main
echo "Created $target ($name) with @siratik/astro-kit v$version."
echo "Next: README.md, \"Starting a new site\"."
