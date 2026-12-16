// publish-folder.sh writes to the `site` branch that Cloudflare deploys, so a wrong name or a
// missing site must never reach a commit, a publish must replace only its own folder, and the
// branch checkout must never be left behind in the repo.
//
// The kit's tests run in a container, where the script refuses to run (it checks /.dockerenv).
// So each test copies bin/ into a throwaway repo with that one path pointed at a file the test
// controls; the rest of the script runs as written. DEPLOY_NODE is a stub that records its
// arguments and rewrites _headers, so no Docker or build is needed.
import { spawnSync } from "node:child_process";
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const BIN = fileURLToPath(new URL("../bin", import.meta.url));
const REWRITTEN = "/*\n  X-Rewritten: yes\n";
const SITE = {
  "index.html": "<html>home</html>",
  ".siratik-deploy": "url=https://example.com\n",
  ".siratik-headers.json": '{"paths":{}}',
  _headers: "/*\n  X-Old: 1\n",
  "about/index.html": "<html>about</html>",
  "embed/old.html": "old",
  "embed/kept-name.html": "v1",
  "deploy-version.txt": "abc 2026-01-01T00:00:00Z\n",
};

let tmp = "";
let repo = "";
let marker = "";
let argsLog = "";

const env = () => ({
  ...process.env,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  DEPLOY_NODE: `sh ${join(tmp, "node-stub.sh")}`,
  STUB_LOG: argsLog,
});

const git = (...args: string[]) => {
  const r = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", env: env() });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};

const run = (...args: string[]) => {
  const r = spawnSync("sh", [join(repo, "kit/bin/publish-folder.sh"), ...args], {
    cwd: repo,
    encoding: "utf8",
    env: env(),
  });
  return { status: r.status, out: r.stdout + r.stderr };
};

async function write(dir: string, files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(join(dir, file, ".."), { recursive: true });
    await writeFile(join(dir, file), text);
  }
}

/** Puts a `site` branch with these files in the repo, leaving `main` checked out. */
function siteBranch(files: Record<string, string>) {
  git("checkout", "-q", "--orphan", "site");
  git("rm", "-rqf", "--cached", ".");
  return (async () => {
    const work = await mkdtemp(join(tmp, "site-"));
    await write(work, files);
    git("--work-tree", work, "add", "-A");
    git("commit", "-q", "-m", "site");
    git("checkout", "-q", "-f", "main");
  })();
}

/** Every file on the site branch, with its contents. */
function branchFiles() {
  const out: Record<string, string> = {};
  for (const f of git("ls-tree", "-r", "--name-only", "site").split("\n"))
    out[f] = git("show", `site:${f}`);
  return out;
}

const leftovers = async () => (await readdir(repo)).filter((f) => f.startsWith(".siratik-site."));

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), "astro-kit-publish-"));
  repo = join(tmp, "repo");
  marker = join(tmp, "dockerenv");
  argsLog = join(tmp, "stub-args");
  await mkdir(repo);
  git("init", "-q", "-b", "main");
  await writeFile(join(repo, "README"), "main");
  git("add", "-A");
  git("commit", "-q", "-m", "main");
  // The kit inside the repo, as in a site (no dist/, so the TypeScript CLI is the one used).
  await cp(BIN, join(repo, "kit/bin"), { recursive: true });
  const script = join(repo, "kit/bin/publish-folder.sh");
  await writeFile(script, (await readFile(script, "utf8")).replace("/.dockerenv", marker));
  await writeFile(
    join(tmp, "node-stub.sh"),
    `printf '%s\\n' "$@" > "$STUB_LOG"\nprintf '${REWRITTEN.replace(/\n/g, "\\n")}' > "$2/_headers"\n`,
  );
  await chmod(join(tmp, "node-stub.sh"), 0o755);
  await write(repo, { "build/embed/index.html": "new embed", "build/embed/kept-name.html": "v2" });
});

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

describe("publish-folder.sh", () => {
  it("refuses bad arguments and names that would reach outside one top-level folder", async () => {
    await siteBranch(SITE);
    const before = git("rev-parse", "site");
    for (const args of [
      [],
      ["embed"],
      ["embed", "build/embed", "--force"],
      ["embed", "build/embed", "--push", "extra"],
      ["", "build/embed"],
      [".git", "build/embed"],
      ["a..b", "build/embed"],
      ["..", "build/embed"],
      ["a/b", "build/embed"],
      ["/abs", "build/embed"],
    ]) {
      expect(run(...args).status, JSON.stringify(args)).toBe(2);
    }
    expect(git("rev-parse", "site")).toBe(before);
    expect(await leftovers()).toEqual([]);
  });

  it("refuses with exit 1, commits nothing and removes its checkout when it can't publish", async () => {
    await mkdir(join(repo, "build/empty"));
    const cases: Array<[Record<string, string>, string]> = [
      [SITE, "build/missing"],
      [SITE, "build/empty"],
      [{ ...SITE, "index.html": "" }, "build/embed"],
      [
        Object.fromEntries(Object.entries(SITE).filter(([f]) => f !== ".siratik-deploy")),
        "build/embed",
      ],
      [
        Object.fromEntries(Object.entries(SITE).filter(([f]) => f !== ".siratik-headers.json")),
        "build/embed",
      ],
    ];
    for (const [files, source] of cases) {
      if (git("branch", "--list", "site")) git("branch", "-q", "-D", "site");
      await siteBranch(files);
      const before = git("rev-parse", "site");
      const r = run("embed", source);
      expect(r.status, `${source}: ${r.out}`).toBe(1);
      expect(git("rev-parse", "site")).toBe(before);
      expect(await leftovers()).toEqual([]);
      expect(git("worktree", "list").split("\n")).toHaveLength(1);
    }
  });

  it("replaces only <name>/, rewrites _headers over the checkout and stamps the commit", async () => {
    await siteBranch(SITE);
    const r = run("embed", "build/embed");
    expect(r.status, r.out).toBe(0);

    const files = branchFiles();
    expect(files["embed/index.html"]).toBe("new embed");
    expect(files["embed/kept-name.html"]).toBe("v2");
    expect(files["embed/old.html"]).toBeUndefined();
    for (const f of ["index.html", ".siratik-deploy", ".siratik-headers.json", "about/index.html"])
      expect(files[f], f).toBe(SITE[f as keyof typeof SITE].trimEnd());
    expect(files._headers).toBe(REWRITTEN.trimEnd());
    expect(files["deploy-version.txt"]).not.toBe(SITE["deploy-version.txt"].trimEnd());

    const [cli, dir] = (await readFile(argsLog, "utf8")).trim().split("\n");
    expect(cli).toBe("kit/src/headers/cli.ts");
    expect(dir).toMatch(/^\.siratik-site\.[A-Za-z0-9]{6}$/);

    const main = git("rev-parse", "--short", "main");
    expect(git("log", "-1", "--format=%s", "site")).toMatch(
      new RegExp(`^chore: publish embed from main ${main}`),
    );
    expect(await leftovers()).toEqual([]);
    expect(git("worktree", "list").split("\n")).toHaveLength(1);
  });

  it("commits nothing when the folder hasn't changed since the last publish", async () => {
    await siteBranch(SITE);
    expect(run("embed", "build/embed").status).toBe(0);
    const after = git("rev-parse", "site");
    const r = run("embed", "build/embed");
    expect(r.status, r.out).toBe(0);
    expect(git("rev-parse", "site")).toBe(after);
    expect(await leftovers()).toEqual([]);
  });

  // A commit that fails (signing broken, a hook refusing) must stop the publish loudly: once it
  // read as committed, the deploy pushed nothing, waited for a stamp that never came and exited 0.
  it("stops with exit 1 and says so when the commit on the site branch fails", async () => {
    await siteBranch(SITE);
    const before = git("rev-parse", "site");
    await writeFile(join(repo, ".git/hooks/pre-commit"), "#!/bin/sh\nexit 1\n");
    await chmod(join(repo, ".git/hooks/pre-commit"), 0o755);
    const r = run("embed", "build/embed");
    expect(r.status, r.out).toBe(1);
    expect(r.out).toContain(
      "Couldn't commit to the site branch (is commit signing working?); nothing was published.",
    );
    expect(r.out).not.toContain("Committed to the local site branch");
    expect(git("rev-parse", "site")).toBe(before);
    expect(await leftovers()).toEqual([]);
    expect(git("worktree", "list").split("\n")).toHaveLength(1);
  });
});
