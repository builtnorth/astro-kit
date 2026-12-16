#!/bin/sh
# Publishes one top-level folder to the `site` branch, beside the site deploy-site.sh put there:
# apps or embeds built apart from the site, the folders the site's deploy keeps with DEPLOY_KEEP.
# The rest of the branch stays as it is; _headers is rewritten over everything, so the folder's
# pages get their own hashes under the site's `headers.paths` policy for them.
#
# Run it on the Mac, never inside the container. Sites call it from their own scripts, once the
# folder is built:
#   sh publish-folder.sh <name> <source> [--push]
# <source> (relative to the repo root) becomes <name>/ on the branch, replacing what was there.
#
# Settings (environment, optional):
#   DEPLOY_NODE   how to run Node for the headers rewrite (default: Docker Compose `install`)
#
# No IndexNow ping: run deploy-site.sh's ping by hand if the folder's pages are indexable.
# The branch checkout is made in the repo, so the container can read it; sites gitignore
# `.siratik-site.*/`.
set -eu

if [ -f /.dockerenv ]; then
  echo "Run this on the Mac, not inside the container: it uses Docker and commits with git." >&2
  exit 1
fi

usage() {
  echo "Usage: publish-folder.sh <name> <source> [--push]" >&2
  exit 2
}
[ $# -ge 2 ] && [ $# -le 3 ] || usage
name=$1
source=$2
push=${3:-}
case "$push" in "" | --push) ;; *) usage ;; esac
case "$name" in
  "" | .* | *..* | /* | */*)
    echo "publish-folder.sh: \"$name\" must be a top-level folder name." >&2
    exit 2
    ;;
esac

root=$(git rev-parse --show-toplevel)
cd "$root"
# shellcheck source=lib/site-branch.sh
. "$(dirname "$0")/lib/site-branch.sh"

[ -d "$source" ] && [ -n "$(ls -A "$source")" ] || {
  echo "$source is missing or empty; not publishing." >&2
  exit 1
}

trap sb_close EXIT
sb_open "$root"

[ -s "$sb_wt/index.html" ] && [ -s "$sb_wt/.siratik-deploy" ] || {
  echo "The site branch has no site yet. Publish the site first (deploy-site.sh)." >&2
  exit 1
}
site_url=$(sed -n 's/^url=//p' "$sb_wt/.siratik-deploy")

rm -rf "${sb_wt:?}/$name"
cp -R "$source" "$sb_wt/$name"
if [ -s "$sb_wt/_headers" ]; then
  [ -s "$sb_wt/.siratik-headers.json" ] || {
    echo "The site branch has _headers but no .siratik-headers.json; publish the site again first." >&2
    exit 1
  }
  sb_headers "${sb_wt#"$root"/}"
fi
sb_commit "publish $name" || exit 0

if [ "$push" = "--push" ]; then
  sb_push_wait "$site_url"
else
  echo "Not pushed. To go live: re-run with --push  (or: git push origin site)"
fi
