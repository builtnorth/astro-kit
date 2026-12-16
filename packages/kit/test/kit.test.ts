import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import kit, { DEPLOY_FILE, type KitOptions } from "../src/index.ts";
import { headersFile } from "../src/headers/headers.ts";
import { HEADERS_FILE } from "../src/headers/write.ts";
import { ICON_FILES } from "../src/icons/icons.ts";

// Hashes worked out outside the code under test (openssl dgst -sha256 -binary | base64).
const HOME = "'sha256-xX5WPT0dSmq0NIUksY1VUDaZzaaaSyuwfsd2jufMTrs='"; // window.home=1
const NESTED = "'sha256-82te0krBgmamEyKO/wlXSFE7c0aFCJs4jRP+rBtmugw='"; // window.nested=1

const KEY = "0123456789abcdef0123456789abcdef";
const site = { name: "Example Co", url: "https://example.com", description: "We make examples." };
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>';

const page = (path: string, script: string) =>
  `<html><head><title>${path}</title><link rel="canonical" href="https://example.com${path}">` +
  `<meta name="description" content="About ${path}"></head><body><script>${script}</script></body></html>`;

const PAGES: Record<string, string> = {
  "index.html": page("/", "window.home=1"),
  "about/index.html": "<html><head></head><body><p>about</p></body></html>",
  "blog/post/index.html": page("/blog/post/", "window.nested=1"),
};

/** The project (where icons.source is resolved) and its build folder. */
let project = "";
let root = "";

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "astro-kit-"));
  root = join(project, "dist");
  for (const [file, html] of Object.entries(PAGES)) {
    await mkdir(join(root, file, ".."), { recursive: true });
    await writeFile(join(root, file), html);
  }
  // Not a page: its text must not be hashed.
  await mkdir(join(root, "_astro"));
  await writeFile(join(root, "_astro", "app.js"), "<script>alert(1)</script>");
  await mkdir(join(project, "src"));
  await writeFile(join(project, "src", "logo.svg"), LOGO);
});

afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

type Hook = (args: unknown) => Promise<void> | void;
const logger = () => ({ info: vi.fn(), warn: vi.fn() });

/**
 * One kit() instance taken through Astro's hooks in order, as a build does. Astro's hook
 * arguments are large; only the parts the kit reads are passed.
 */
function run(options: KitOptions) {
  const hooks = kit(options).hooks as unknown as Record<
    "astro:config:setup" | "astro:build:done",
    Hook
  >;
  const injectRoute = vi.fn();
  const setupLogger = logger();
  const setup = () =>
    hooks["astro:config:setup"]({
      config: { root: pathToFileURL(`${project}/`) },
      updateConfig: vi.fn(),
      injectRoute,
      logger: setupLogger,
    });
  return {
    setup,
    async build() {
      await setup();
      const buildLogger = logger();
      await hooks["astro:build:done"]({ dir: pathToFileURL(`${root}/`), logger: buildLogger });
      return buildLogger;
    },
    patterns: () => injectRoute.mock.calls.map(([route]) => (route as { pattern: string }).pattern),
    warnings: () => setupLogger.warn.mock.calls.map(([message]) => String(message)),
  };
}

const build = (options: KitOptions) => run(options).build();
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
    // production; a worker without the live origin marks the live site noindex.
    it("writes each feature's file from every built page, and the worker with the live origin", async () => {
      const options = {
        site: { ...site, email: "hi@example.com" },
        headers: { thirdParties: ["calendly" as const] },
        llmsTxt: true,
        indexNow: { key: KEY },
      };
      const log = await build(options);

      const headers = await read("_headers");
      expect(headers).toBe(headersFile(Object.values(PAGES), options.headers));
      expect(headers).toContain(`script-src 'self' ${NESTED} ${HOME};`);
      expect(headers).toContain("frame-src https://calendly.com;");

      const source = await readFile(new URL("../src/headers/worker.ts", import.meta.url), "utf8");
      const worker = await read("worker.ts");
      expect(worker).toBe(source.replace('"__SITE_ORIGIN__"', '"https://example.com"'));
      expect(worker).toContain('SITE_ORIGIN: string = "https://example.com";');
      expect(worker).not.toContain("__SITE_ORIGIN__");

      expect(await read("sitemap.xml")).toContain("<loc>https://example.com/blog/post/</loc>");
      expect(await read("llms.txt")).toContain("- [/blog/post/](https://example.com/blog/post/)");
      expect(await read(".well-known/security.txt")).toMatch(
        /^Contact: mailto:hi@example\.com\nExpires: /,
      );
      expect(await read(DEPLOY_FILE)).toBe(`url=https://example.com\nindexnow_key=${KEY}\n`);
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("(3 pages)"));
    });

    it("uses securityTxt.contact over the site email", async () => {
      await build({
        site: { ...site, email: "hi@example.com" },
        securityTxt: { contact: ["https://example.com/report"] },
      });
      const txt = await read(".well-known/security.txt");
      expect(txt).toMatch(/^Contact: https:\/\/example\.com\/report\nExpires: /);
      expect(txt).not.toContain("mailto:");
    });

    // A feature turned off must not leave a stale or unwanted file in the deploy, and a
    // security.txt with no contact would tell reporters nothing.
    it("writes nothing for features that are off, but always the deploy file", async () => {
      const before = await readdir(root);
      await build({ site, headers: false, sitemap: false, indexNow: false });
      await build({
        site: { ...site, email: "hi@example.com" },
        headers: false,
        sitemap: false,
        indexNow: false,
        securityTxt: false,
      });
      expect((await readdir(root)).sort()).toEqual(
        [...before, DEPLOY_FILE, ".assetsignore"].sort(),
      );
      expect(await read(DEPLOY_FILE)).toBe("url=https://example.com\nindexnow_key=\n");
    });

    it("writes the icons from the project's source image when icons is on", async () => {
      const log = await build({ site, icons: { source: "src/logo.svg" } });
      const files = await readdir(root);
      for (const file of [...ICON_FILES, "icon.svg"]) expect(files, file).toContain(file);
      expect(await read("icon.svg")).toBe(LOGO);
      expect(log.info).toHaveBeenCalledWith(expect.stringContaining("favicon.ico"));
    });

    // The deploy file and the saved headers options are for the deploy script only; served,
    // they would be public files the site never meant to publish. The site's own ignore lines
    // must survive.
    it("lists the deploy and headers files in .assetsignore once, keeping the lines already there", async () => {
      const ours = `${DEPLOY_FILE}\n${HEADERS_FILE}\n`;
      await build({ site });
      expect(await read(".assetsignore")).toBe(ours);

      await writeFile(join(root, ".assetsignore"), "drafts\n*.map");
      await build({ site });
      expect(await read(".assetsignore")).toBe(`drafts\n*.map\n${ours}`);
      await build({ site });
      expect(await read(".assetsignore")).toBe(`drafts\n*.map\n${ours}`);

      // A list from before the headers file existed gets only the missing line.
      await writeFile(join(root, ".assetsignore"), `drafts\n${DEPLOY_FILE}\n`);
      await build({ site });
      expect(await read(".assetsignore")).toBe(`drafts\n${ours}`);
    });

    // Cloudflare applies _redirects before static files, so a redirect on a file the kit
    // writes would hide that file from every crawler and browser.
    it("throws when _redirects redirects a file the kit writes, and only then", async () => {
      const on: KitOptions = {
        site: { ...site, email: "hi@example.com" },
        llmsTxt: true,
        icons: { source: "src/logo.png" },
      };
      await writeFile(join(project, "src", "logo.png"), "");
      const owned: [string, Partial<KitOptions>][] = [
        ["/robots.txt", { robots: false }],
        ["/sitemap.xml", { sitemap: false }],
        ["/llms.txt", { llmsTxt: false }],
        ["/.well-known/security.txt", { securityTxt: false }],
        ...[...ICON_FILES, "icon.svg"].map((f): [string, Partial<KitOptions>] => [
          `/${f}`,
          { icons: false },
        ]),
      ];
      for (const [path, off] of owned) {
        await writeFile(join(root, "_redirects"), `/old /about/ 301\n  ${path}  /about/ 302\n`);
        await expect(build(on), path).rejects.toThrow(
          `@siratik/astro-kit: _redirects redirects ${path}, which the kit writes. Remove that line.`,
        );
        await expect(build({ ...on, icons: false, ...off }), path).resolves.toBeDefined();
      }

      await writeFile(
        join(root, "_redirects"),
        "# /robots.txt /about/ 301\n/robots.txt.bak /about/ 301\n",
      );
      await expect(build({ ...on, icons: false })).resolves.toBeDefined();
    });

    // A section's pages must be hashed into the section's own CSP, not the site's: the site
    // would otherwise allow the section's scripts, and the section would block its own. The
    // saved options are what a later deploy rewrites _headers with, so they must be the
    // resolved ones the build used.
    it("writes _headers with each section's pages apart, and saves the headers options", async () => {
      const csp = { "default-src": ["'self'"] };
      await build({ site, headers: { paths: { "/blog/": { csp } } } });
      const [siteBlock = "", blogBlock = ""] = (await read("_headers")).split("\n/blog/*\n");
      expect(siteBlock).toContain(`script-src 'self' ${HOME};`);
      expect(siteBlock).not.toContain(NESTED);
      expect(blogBlock).toContain(
        `  Content-Security-Policy: default-src 'self'; script-src ${NESTED}\n`,
      );
      expect(JSON.parse(await read(HEADERS_FILE))).toStrictEqual({
        thirdParties: [],
        sources: {},
        paths: { "/blog/": { csp, headers: {} } },
      });
    });

    // Grouped, crawlers start from the index; a redirect on any file the index lists would
    // hide that whole section from search engines.
    it("writes every grouped sitemap file, and _redirects can't take any of them over", async () => {
      const grouped: KitOptions = { site, sitemap: { groups: { "/blog/": "blog" } } };
      await build(grouped);
      const files = await readdir(root);
      for (const file of ["sitemap-index.xml", "sitemap-blog.xml", "sitemap-pages.xml"])
        expect(files, file).toContain(file);
      expect(files).not.toContain("sitemap.xml");
      expect(await read("sitemap-blog.xml")).toContain("<loc>https://example.com/blog/post/</loc>");

      for (const path of ["/sitemap-index.xml", "/sitemap-pages.xml", "/sitemap-blog.xml"]) {
        await writeFile(join(root, "_redirects"), `${path} /about/ 301\n`);
        await expect(build(grouped), path).rejects.toThrow(
          `@siratik/astro-kit: _redirects redirects ${path}, which the kit writes. Remove that line.`,
        );
      }
    });

    // A broken link or redirect map is a 404 for visitors; the build must stop and list every
    // problem at once, not one per rebuild.
    it("throws one error listing every broken link and redirect", async () => {
      await writeFile(
        join(root, "index.html"),
        page("/", "window.home=1").replace(
          "<body>",
          '<body><a href="/nope/">x</a><a href="/about">y</a><a href="/old/">z</a>',
        ),
      );
      await writeFile(join(root, "_redirects"), "/old/ /about/ 301\n/gone /missing/ 301\n");
      await expect(build({ site })).rejects.toThrow(
        [
          "@siratik/astro-kit: 4 broken link(s) or redirect(s)",
          "  _redirects line 2: /gone -> /missing/, which isn't in the build",
          "  index.html: links to /nope/, which isn't in the build",
          "  index.html: links to /about; the page is /about/",
          "  index.html: links to /old/, which redirects to /about/; link there",
        ].join("\n"),
      );
      // Off, each check stops reporting.
      await expect(build({ site, links: false })).rejects.toThrow(
        /^[^\n]*1 broken[^]*_redirects line 2/,
      );
      await expect(build({ site, redirects: false })).rejects.toThrow(/^[^\n]*3 broken/);
      await expect(build({ site, links: false, redirects: false })).resolves.toBeDefined();
    });

    // The site's own footer links to the files the kit writes; they must count as built.
    it("counts the files the kit writes as part of the build for the link check", async () => {
      await writeFile(
        join(root, "index.html"),
        page("/", "window.home=1").replace(
          "<body>",
          '<body><a href="/llms.txt">a</a><a href="/sitemap.xml">b</a>' +
            '<a href="/.well-known/security.txt">c</a><a href="/favicon.ico">d</a>',
        ),
      );
      await expect(
        build({
          site: { ...site, email: "hi@example.com" },
          llmsTxt: true,
          icons: { source: "src/logo.svg" },
        }),
      ).resolves.toBeDefined();
    });
  });

  describe("astro:config:setup", () => {
    it("adds each enabled feature's route and none for features that are off", async () => {
      const on = run({
        site,
        indexNow: { key: KEY },
        markdown: { collections: { posts: "/posts/" } },
      });
      await on.setup();
      expect(on.patterns()).toEqual(["/robots.txt", "/[...path].md", `/${KEY}.txt`]);
      const off = run({ site, robots: false, indexNow: false });
      await off.setup();
      expect(off.patterns()).toEqual([]);
    });

    // On with nothing to work with, a feature silently does nothing unless the build says so.
    it("warns when IndexNow has no key or security.txt has no contact, and not otherwise", async () => {
      const bare = run({ site });
      await bare.setup();
      expect(bare.warnings()).toEqual([
        expect.stringContaining("indexNow"),
        expect.stringContaining("securityTxt"),
      ]);
      const complete = run({ site: { ...site, email: "hi@example.com" }, indexNow: { key: KEY } });
      await complete.setup();
      expect(complete.warnings()).toEqual([]);
      const off = run({ site, indexNow: false, securityTxt: false });
      await off.setup();
      expect(off.warnings()).toEqual([]);
    });

    // A missing image would otherwise fail deep in the build, or ship without icons.
    it("throws when the icon source doesn't exist", () => {
      expect(() => run({ site, icons: { source: "src/missing.svg" } }).setup()).toThrow(
        "@siratik/astro-kit: icons.source src/missing.svg doesn't exist",
      );
    });
  });
});
