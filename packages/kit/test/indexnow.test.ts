import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("../bin/indexnow.sh", import.meta.url));
const ORIGIN = "https://example.com";
const KEY = "0123456789abcdef0123456789abcdef";

let repo = "";

/** Runs the script in dry-run mode, so nothing is ever sent to IndexNow. */
const run = (...args: string[]) => {
  const r = spawnSync("sh", [SCRIPT, ...args], {
    encoding: "utf8",
    env: { ...process.env, INDEXNOW_DRY_RUN: "1" },
  });
  return { status: r.status, out: r.stdout + r.stderr };
};

const git = (...args: string[]) => {
  const r = spawnSync(
    "git",
    ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(r.stderr);
};

async function commit(files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(join(repo, file, ".."), { recursive: true });
    await writeFile(join(repo, file), text);
  }
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "publish");
}

const html = (body: string, css = "index.abc123.css", robots = "") =>
  `<html><head>${robots}<link rel="stylesheet" href="/_astro/${css}"></head><body>${body}</body></html>`;

beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), "astro-kit-indexnow-"));
  git("init", "-q");
});

afterEach(async () => {
  await rm(repo, { recursive: true, force: true });
});

describe("indexnow.sh", () => {
  // Submitting unchanged or hidden pages spends the site's IndexNow budget and can surface
  // noindex pages; missing a changed page leaves search engines on the old version.
  it("lists only pages and Markdown versions whose content changed", async () => {
    await commit({
      "index.html": html("home"),
      "about/index.html": html("about"),
      "posts/hello.md": "# Hello",
      "styles/index.html": html("styles"),
      "same/index.html": html("same"),
      "draft/index.html": html("draft"),
      "_astro/index.abc123.css": "a{}",
      "_astro/page/index.html": html("asset"),
      "robots.txt": "User-agent: *",
    });
    await commit({
      "index.html": html("home v2"),
      "about/index.html": html("about v2"),
      "posts/hello.md": "# Hello again",
      // Only the hashed asset name changed: every build does this.
      "styles/index.html": html("styles", "index.def456.css"),
      "draft/index.html": html(
        "draft v2",
        "index.abc123.css",
        '<meta name="robots" content="noindex">',
      ),
      "_astro/index.def456.css": "b{}",
      "_astro/page/index.html": html("asset v2"),
      "robots.txt": "User-agent: *\nAllow: /",
    });

    const { status, out } = run(repo, ORIGIN, KEY);
    expect(status).toBe(0);
    expect(out).toBe(
      "IndexNow (dry run): would submit 3 URL(s):\n" +
        "https://example.com/about/\n" +
        "https://example.com/\n" +
        "https://example.com/posts/hello.md\n",
    );
  });

  it("submits nothing and succeeds without a key or when the commits can't be compared", async () => {
    await commit({ "index.html": html("home") });
    const noKey = run(repo, ORIGIN, "");
    expect(noKey.status).toBe(0);
    expect(noKey.out).toMatch(/nothing submitted/);

    // A first publish has no previous commit.
    const first = run(repo, ORIGIN, KEY);
    expect(first.status).toBe(0);
    expect(first.out).toMatch(/nothing submitted/);
    expect(first.out).not.toMatch(/would submit/);
  });

  // The key and origin are written into the JSON body and the key's URL.
  it("exits 2 for a malformed key or origin", async () => {
    await commit({ "index.html": html("home") });
    for (const key of [KEY.slice(1), `${KEY}0`, `${KEY.slice(1)}g`, `${KEY.slice(1)}"`])
      expect(run(repo, ORIGIN, key).status, key).toBe(2);
    for (const origin of ["example.com", "ftp://example.com", "/"])
      expect(run(repo, origin, KEY).status, origin).toBe(2);
  });
});
