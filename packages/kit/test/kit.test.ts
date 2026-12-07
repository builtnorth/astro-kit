import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AstroIntegration } from "astro";
import kit, { DEPLOY_FILE, type KitOptions } from "../src/index.ts";
import { headersFile } from "../src/headers/headers.ts";

// Hashes worked out outside the code under test (openssl dgst -sha256 -binary | base64).
const HOME = "'sha256-xX5WPT0dSmq0NIUksY1VUDaZzaaaSyuwfsd2jufMTrs='"; // window.home=1
const NESTED = "'sha256-82te0krBgmamEyKO/wlXSFE7c0aFCJs4jRP+rBtmugw='"; // window.nested=1

const KEY = "0123456789abcdef0123456789abcdef";
const site = { name: "Example Co", url: "https://example.com", description: "We make examples." };

const page = (path: string, script: string) =>
  `<html><head><title>${path}</title><link rel="canonical" href="https://example.com${path}">` +
  `<meta name="description" content="About ${path}"></head><body><script>${script}</script></body></html>`;

const PAGES: Record<string, string> = {
  "index.html": page("/", "window.home=1"),
  "about/index.html": "<html><head></head><body><p>about</p></body></html>",
  "blog/post/index.html": page("/blog/post/", "window.nested=1"),
};

let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "astro-kit-"));
  for (const [file, html] of Object.entries(PAGES)) {
    await mkdir(join(root, file, ".."), { recursive: true });
    await writeFile(join(root, file), html);
  }
  // Not a page: its text must not be hashed.
  await mkdir(join(root, "_astro"));
  await writeFile(join(root, "_astro", "app.js"), "<script>alert(1)</script>");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

type Hooks = AstroIntegration["hooks"];
/** Astro's hook arguments are large; the tests pass only the parts the kit reads. */
const hook = (options: KitOptions, name: keyof Hooks) => {
  const fn = kit(options).hooks[name];
  if (!fn) throw new Error(`no ${name} hook`);
  return fn as unknown as (args: unknown) => Promise<void> | void;
};

async function build(options: KitOptions) {
  const logger = { info: vi.fn(), warn: vi.fn() };
  await hook(options, "astro:build:done")({ dir: pathToFileURL(`${root}/`), logger });
  return logger;
}

const read = (file: string) => readFile(join(root, file), "utf8");

describe("kit()", () => {
  // A misspelt feature that was silently ignored would ship a site without it.
  it("throws as soon as it's called with invalid options", () => {
    expect(() => kit({ site, llmsText: true } as unknown as KitOptions)).toThrow(
      /^@siratik\/astro-kit: invalid options/,
    );
  });

  describe("astro:build:done", () => {
    // A page the hook misses (nested ones included) has its inline scripts blocked in
    // production; a missing worker.ts leaves the deploy without the nonce Worker.
    it("writes each feature's file from every built page, and the worker", async () => {
      const options = {
        site,
        headers: { thirdParties: ["calendly" as const] },
        llmsTxt: true,
        indexNow: { key: KEY },
      };
      const logger = await build(options);

      const headers = await read("_headers");
      expect(headers).toBe(headersFile(Object.values(PAGES), options.headers));
      expect(headers).toContain(`script-src 'self' ${NESTED} ${HOME};`);
      expect(headers).toContain("frame-src https://calendly.com;");

      const worker = fileURLToPath(new URL("../src/headers/worker.ts", import.meta.url));
      expect(await read("worker.ts")).toBe(await readFile(worker, "utf8"));

      expect(await read("sitemap.xml")).toContain("<loc>https://example.com/blog/post/</loc>");
      expect(await read("llms.txt")).toContain("- [/blog/post/](https://example.com/blog/post/)");
      expect(await read(DEPLOY_FILE)).toBe(`url=https://example.com\nindexnow_key=${KEY}\n`);
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("(3 pages)"));
    });

    // A feature turned off must not leave a stale or unwanted file in the deploy.
    it("writes nothing for features that are off, but always the deploy file", async () => {
      const before = await readdir(root);
      await build({ site, headers: false, sitemap: false, indexNow: false });
      expect((await readdir(root)).sort()).toEqual(
        [...before, DEPLOY_FILE, ".assetsignore"].sort(),
      );
      expect(await read(DEPLOY_FILE)).toBe("url=https://example.com\nindexnow_key=\n");
    });

    // The deploy file is for the deploy script only; served, it would be a public file the
    // site never meant to publish. The site's own ignore lines must survive.
    it("lists the deploy file in .assetsignore once, keeping the lines already there", async () => {
      await build({ site });
      expect(await read(".assetsignore")).toBe(`${DEPLOY_FILE}\n`);

      await writeFile(join(root, ".assetsignore"), "drafts\n*.map");
      await build({ site });
      expect(await read(".assetsignore")).toBe(`drafts\n*.map\n${DEPLOY_FILE}\n`);
      await build({ site });
      expect(await read(".assetsignore")).toBe(`drafts\n*.map\n${DEPLOY_FILE}\n`);
    });

    // Cloudflare applies _redirects before static files, so a redirect on a file the kit
    // writes would hide that file from every crawler.
    it("throws when _redirects redirects a file the kit writes, and only then", async () => {
      const owned = [
        ["/robots.txt", { robots: false }],
        ["/sitemap.xml", { sitemap: false }],
        ["/llms.txt", { llmsTxt: false }],
      ] as const;
      for (const [path, off] of owned) {
        await writeFile(join(root, "_redirects"), `/old /new 301\n  ${path}  /elsewhere 302\n`);
        await expect(build({ site, llmsTxt: true }), path).rejects.toThrow(
          `@siratik/astro-kit: _redirects redirects ${path}, which the kit writes. Remove that line.`,
        );
        await expect(build({ site, llmsTxt: true, ...off }), path).resolves.toBeDefined();
      }

      await writeFile(join(root, "_redirects"), "# /robots.txt /x 301\n/robots.txt.bak /x 301\n");
      await expect(build({ site, llmsTxt: true })).resolves.toBeDefined();
    });
  });

  describe("astro:config:setup", () => {
    function setup(options: KitOptions) {
      const injectRoute = vi.fn();
      const logger = { info: vi.fn(), warn: vi.fn() };
      void hook(
        options,
        "astro:config:setup",
      )({
        config: {},
        updateConfig: vi.fn(),
        injectRoute,
        logger,
      });
      const patterns = injectRoute.mock.calls.map(
        ([route]) => (route as { pattern: string }).pattern,
      );
      return { patterns, warn: logger.warn };
    }

    it("adds each enabled feature's route and none for features that are off", () => {
      expect(
        setup({ site, indexNow: { key: KEY }, markdown: { collections: { posts: "/posts/" } } }),
      ).toEqual({
        patterns: ["/robots.txt", "/[...path].md", `/${KEY}.txt`],
        warn: expect.anything(),
      });
      expect(setup({ site, robots: false, indexNow: false }).patterns).toEqual([]);
    });

    // On with no key, deploys silently skip IndexNow unless the build says so.
    it("warns when IndexNow is on without a key", () => {
      expect(setup({ site }).warn).toHaveBeenCalledOnce();
      expect(setup({ site, indexNow: { key: KEY } }).warn).not.toHaveBeenCalled();
      expect(setup({ site, indexNow: false }).warn).not.toHaveBeenCalled();
    });
  });
});
