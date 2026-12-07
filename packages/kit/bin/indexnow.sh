#!/bin/sh
# Tells IndexNow (Bing, Yandex, Naver, Seznam, Yep and others; not Google) which pages changed
# in a publish. Compares two commits of the `site` branch and submits only pages and Markdown
# versions whose content changed. New /_astro/<hash> file names alone don't count, since every
# build renames them, so a styling-only publish submits nothing. Pages marked noindex are
# skipped. deploy-site.sh runs it once the publish is live.
#
#   sh indexnow.sh <site-branch-checkout> <origin> <key> [from=HEAD~1] [to=HEAD]
#   INDEXNOW_DRY_RUN=1 sh indexnow.sh ...    lists the URLs without submitting them
set -eu

repo=${1:-}
origin=${2:-}
key=${3:-}
from=${4:-HEAD~1}
to=${5:-HEAD}
[ -n "$repo" ] && [ -n "$origin" ] || {
  echo "Usage: indexnow.sh <site-branch-checkout> <origin> <key> [from] [to]" >&2
  exit 2
}
case "$origin" in
  https://* | http://*) ;;
  *) echo "IndexNow: origin must be a URL, got \"$origin\"." >&2; exit 2 ;;
esac
if [ -z "$key" ]; then
  echo "IndexNow: no key set (indexNow: { key } in kit()); nothing submitted."
  exit 0
fi
case "$key" in
  *[!0-9a-f]*) echo "IndexNow: the key must be 32 hex characters." >&2; exit 2 ;;
esac
[ ${#key} -eq 32 ] || { echo "IndexNow: the key must be 32 hex characters." >&2; exit 2; }

if ! files=$(git -C "$repo" diff --name-only "$from" "$to" 2>/dev/null); then
  echo "IndexNow: can't compare $from and $to (first publish?); nothing submitted."
  exit 0
fi

# A file's content at a commit with /_astro/ hashes taken out; empty where it doesn't exist.
content() {
  git -C "$repo" show "$1:$2" 2>/dev/null | sed -E "s#/_astro/[^\"' )]+#/_astro/#g" || true
}

urls=""
for file in $files; do
  case "$file" in
    _astro/*) continue ;;
    index.html) path="/" ;;
    */index.html) path="/${file%index.html}" ;;
    *.md) path="/$file" ;;
    *) continue ;;
  esac
  if git -C "$repo" show "$to:$file" 2>/dev/null | grep -qiE '<meta name="robots" content="noindex'; then
    continue
  fi
  [ "$(content "$from" "$file")" != "$(content "$to" "$file")" ] || continue
  urls="$urls${origin%/}$path
"
done

if [ -z "$urls" ]; then
  echo "IndexNow: no page content changed; nothing submitted."
  exit 0
fi
count=$(printf '%s' "$urls" | grep -c .)
if [ -n "${INDEXNOW_DRY_RUN:-}" ]; then
  printf 'IndexNow (dry run): would submit %s URL(s):\n%s' "$count" "$urls"
  exit 0
fi

host=${origin#*://}
host=${host%%/*}
list=$(printf '%s' "$urls" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/.*/"&"/' | paste -sd, -)
body="{\"host\":\"$host\",\"key\":\"$key\",\"keyLocation\":\"${origin%/}/$key.txt\",\"urlList\":[$list]}"
status=$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json; charset=utf-8' --data "$body" \
  https://api.indexnow.org/indexnow)
# 200 and 202 both mean accepted (202: the key is still being checked).
case "$status" in
  200 | 202) echo "IndexNow: submitted $count URL(s) ($status)." ;;
  *) echo "IndexNow: rejected with HTTP $status." >&2; exit 1 ;;
esac
