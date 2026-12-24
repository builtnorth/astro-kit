import type { APIRequestContext, Page } from "@playwright/test";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../src/qa/a11y.ts";
import { PARTS, partOf, sitemapPaths, timeFor } from "../src/qa/pages.ts";

/** What the stand-in for axe finds: each violation's id and its nodes' targets. */
let found: Record<string, string[][]> = {};
vi.mock("@axe-core/playwright", () => ({
  default: class {
    withTags() {
      return this;
    }
    async analyze() {
      return {
        violations: Object.entries(found).map(([id, targets]) => ({
          id,
          help: "help",
          nodes: targets.map((target) => ({ target, any: [], all: [], none: [] })),
        })),
      };
    }
  },
}));

/** A frame's actual URL, and the frames inside it by selector. */
interface FakeFrame {
  url: string;
  frames?: Record<string, FakeFrame>;
}

const frameOf = ({ url, frames = {} }: FakeFrame): unknown => ({
  url: () => url,
  $: async (selector: string) => {
    const inner = frames[selector];
    return inner ? { contentFrame: async () => frameOf(inner) } : null;
  },
});

/** A page on the QA server with these frames, by selector. */
function pageWith(frames: Record<string, FakeFrame>): Page {
  const url = "http://127.0.0.1:8787/book/";
  return {
    url: () => url,
    mainFrame: () => frameOf({ url, frames }),
    addStyleTag: async () => ({ evaluate: async () => {} }),
  } as unknown as Page;
}

/** A request context serving fixed bodies by path; anything else is a 404. */
function serve(files: Record<string, string>): APIRequestContext {
  return {
    get: async (path: string) => {
      const body = files[path];
      return {
        ok: () => body !== undefined,
        status: () => (body === undefined ? 404 : 200),
        text: async () => body ?? "",
      };
    },
  } as unknown as APIRequestContext;
}

const urlset = (...paths: string[]) =>
  `<urlset>${paths.map((p) => `<url><loc>https://example.com${p}</loc></url>`).join("")}</urlset>`;

describe("sitemapPaths", () => {
  // QA checks the pages it finds here; a grouped sitemap read as a flat one would check the
  // sitemap files instead of the pages, and every section's pages would go unchecked.
  it("follows robots.txt to the index and each file it lists, returning sorted unique page paths", async () => {
    const request = serve({
      "/robots.txt": "User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap-index.xml\n",
      "/sitemap-index.xml":
        "<sitemapindex><sitemap><loc>https://example.com/sitemap-pages.xml</loc></sitemap>" +
        "<sitemap><loc>https://example.com/sitemap-blog.xml</loc></sitemap></sitemapindex>",
      "/sitemap-pages.xml": urlset("/", "/about/"),
      "/sitemap-blog.xml": urlset("/blog/b/", "/blog/a/", "/about/"),
    });
    expect(await sitemapPaths(request)).toEqual(["/", "/about/", "/blog/a/", "/blog/b/"]);
  });

  it("reads /sitemap.xml when robots.txt names no sitemap", async () => {
    expect(await sitemapPaths(serve({ "/sitemap.xml": urlset("/x/") }))).toEqual(["/x/"]);
  });

  // A missing sitemap file must fail QA, not pass it with fewer pages checked.
  it("throws when a file the index lists isn't served", async () => {
    const request = serve({
      "/robots.txt": "Sitemap: https://example.com/sitemap-index.xml\n",
      "/sitemap-index.xml":
        "<sitemapindex><sitemap><loc>https://example.com/sitemap-gone.xml</loc></sitemap></sitemapindex>",
    });
    await expect(sitemapPaths(request)).rejects.toThrow("/sitemap-gone.xml returned 404");
  });
});

describe("partOf and timeFor", () => {
  // A page in no part is never checked, and nothing would say so.
  it("puts every page in exactly one part, and allows more time for more pages", () => {
    for (let count = 0; count <= PARTS * 2 + 1; count++) {
      const paths = Array.from({ length: count }, (_, i) => `/${i}/`);
      const parts = Array.from({ length: PARTS }, (_, part) => partOf(paths, part));
      expect(parts.flat().sort(), `${count} pages`).toEqual([...paths].sort());
      expect(timeFor([...paths, "/more/"])).toBeGreaterThan(timeFor(paths));
    }
  });
});

describe("axeViolations", () => {
  const calendly = { url: "https://calendly.com/example" };
  const page = pageWith({
    "#calendly": calendly,
    "#own": { url: "http://127.0.0.1:8787/embed/", frames: { "#booking": calendly } },
    "#blank": { url: "about:blank" },
    "#srcdoc": { url: "about:srcdoc" },
  });

  // Dropping too much is the danger: a real problem on the site would pass QA unseen. So a
  // frame that can't be found any more keeps its findings too.
  it("keeps findings on the page, on a frame element and inside the site's own frames", async () => {
    found = {
      "color-contrast": [
        ["main p"],
        ["#own", "p"],
        ["#blank", "p"],
        ["#srcdoc", "p"],
        ["#gone", "p"],
      ],
      "frame-title": [["#calendly"], ["#own", "#booking"]],
    };
    expect(await axeViolations(page)).toEqual([
      "color-contrast: help (main p, #own p, #blank p, #srcdoc p, #gone p)",
      "frame-title: help (#calendly, #own #booking)",
    ]);
  });

  it("drops findings inside another site's frame at any depth, and only those from a mixed violation", async () => {
    found = {
      "button-name": [["#calendly", "button"]],
      "link-name": [["#own", "#booking", "a"]],
      "color-contrast": [["#calendly", "p"], ["main p"], ["#own", "#booking", "p"]],
    };
    expect(await axeViolations(page)).toEqual(["color-contrast: help (main p)"]);
  });
});
