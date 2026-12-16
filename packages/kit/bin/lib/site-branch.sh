# The `site` branch steps the kit's publish commands share (deploy-site.sh, publish-folder.sh).
# Sourced, never run: expects `set -eu`, the repo root in $root and as the current folder.
# Callers run sb_commit and sb_push_wait as `sb_x || ...`, where `set -e` doesn't apply inside the
# function, so each step that can fail is checked by hand.

# A checkout of the `site` branch in a new folder; sets sb_wt (its path), sb_src, sb_branch and
# sb_note (what is being published from). $1, when given, is the folder to make it in: inside the
# repo when the container has to read it. Callers remove it with sb_close (trap ... EXIT).
sb_open() {
  sb_src=$(git rev-parse --short HEAD)
  sb_branch=$(git rev-parse --abbrev-ref HEAD)
  sb_note=""
  [ -z "$(git status --porcelain)" ] || sb_note=" (with uncommitted changes)"
  if [ -n "${1:-}" ]; then
    sb_wt=$(mktemp -d "$1/.siratik-site.XXXXXX")
  else
    sb_wt=$(mktemp -d)
  fi
  if git show-ref --verify --quiet refs/heads/site; then
    git worktree add -q "$sb_wt" site
  elif git ls-remote --exit-code --heads origin site >/dev/null 2>&1; then
    git fetch -q origin site
    git worktree add -q -b site "$sb_wt" origin/site
  else
    git worktree add -q --orphan -b site "$sb_wt"
  fi
}

# Stops the whole publish with a message: a failed step must never read as published.
sb_fail() {
  echo "$1" >&2
  exit 1
}

sb_close() {
  [ -n "${sb_wt:-}" ] || return 0
  git worktree remove --force "$sb_wt" >/dev/null 2>&1 || rm -rf "$sb_wt"
}

# Rewrites <dir>/_headers over every page in it, with the options the build saved there
# (.siratik-headers.json). <dir> is relative to the repo root: it runs in the container.
sb_headers() {
  kit=$(cd "$(dirname "$0")/.." && pwd)
  kit=${kit#"$root"/}
  cli="$kit/dist/headers/cli.js"
  [ -f "$root/$cli" ] || cli="$kit/src/headers/cli.ts"
  node=${DEPLOY_NODE:-docker compose run --rm --no-deps install node}
  sh -c "$node $cli $1" >/dev/null || {
    echo "Couldn't rewrite _headers; not publishing." >&2
    return 1
  }
}

# Stamps and commits everything in the checkout as "chore: <$1> from <branch> <sha>". Returns 1,
# committing nothing, when nothing but the stamp would change. Sets sb_stamp.
sb_commit() {
  git -C "$sb_wt" add -A || sb_fail "Couldn't stage the files on the site branch."
  if git -C "$sb_wt" diff --cached --quiet -- . ':!deploy-version.txt'; then
    echo "Nothing on the site branch would change; nothing to publish."
    return 1
  fi
  # A stamp unique to this publish: after pushing, the live site must serve it, which proves
  # Cloudflare deployed this build (a failed Cloudflare build leaves the old site up silently).
  sb_stamp="$sb_src $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf '%s\n' "$sb_stamp" >"$sb_wt/deploy-version.txt" || sb_fail "Couldn't write the stamp."
  git -C "$sb_wt" add deploy-version.txt || sb_fail "Couldn't stage the stamp."
  git -C "$sb_wt" commit -q -m "chore: $1 from $sb_branch $sb_src$sb_note" ||
    sb_fail "Couldn't commit to the site branch (is commit signing working?); nothing was published."
  echo "Committed to the local site branch: $(git -C "$sb_wt" log -1 --format='%h %s')"
}

# Pushes the branch and waits, up to 5 minutes, until <$1> (the live origin) serves this stamp.
sb_push_wait() {
  git -C "$sb_wt" push -u origin site || sb_fail "Couldn't push the site branch; nothing went live."
  echo "Pushed. Waiting for Cloudflare to deploy it to $1…"
  live=""
  for _ in $(seq 1 30); do
    live=$(curl -fsS "$1/deploy-version.txt?$(date +%s)" 2>/dev/null || true)
    [ "$live" = "$sb_stamp" ] && break
    sleep 10
  done
  if [ "$live" != "$sb_stamp" ]; then
    echo "Cloudflare hasn't deployed this build after 5 minutes; $1 still serves: ${live:-no stamp}." >&2
    echo "Check the Worker's build log in the Cloudflare dashboard." >&2
    return 1
  fi
  echo "Live on $1."
}
