import { describe, expect, it } from "vitest";
import type { BuiltPage } from "../src/build/pages.ts";
import { llmsTxt } from "../src/llms/llms.ts";

const site = {
  name: "Example Co",
  url: "https://example.com",
  description: "We make examples.",
  email: "hi@example.com",
};

const page = (path: string, extra: Partial<BuiltPage> = {}): BuiltPage => ({
  file: "x.html",
  html: "",
  canonical: `https://example.com${path}`,
  noindex: false,
  ...extra,
});

describe("llmsTxt", () => {
  // The file is the site's guide for AI tools: a hidden page listed, a page under the wrong
  // heading or a link to the HTML when a Markdown version exists all mislead them.
  it("groups indexable pages by longest section prefix, Pages last, Markdown links first", () => {
    const pages = [
      page("/", { title: "Home | Example Co" }),
      page("/services/", { title: "Services | Example Co", description: "All services" }),
      page("/services/web/", { title: "Web | Example Co", description: "Websites" }),
      page("/services/audit/", { title: "Audit | Example Co", description: "Audits" }),
      page("/services/extra/seo/", { title: "SEO | Example Co" }),
      page("/posts/hello/", { title: "Hello | Example Co", markdown: "/posts/hello.md" }),
      page("/about/", { title: "About | Example Co", description: "Who we are" }),
      page("/secret/", { title: "Secret", noindex: true }),
      { ...page("/draft/", { title: "Draft" }), canonical: undefined },
    ];
    const out = llmsTxt(pages, {
      site,
      intro: "Read this first.",
      sections: {
        "/services/": "Services",
        "/services/extra/": "Extras",
        "/posts/": "Posts",
        "/empty/": "Empty",
      },
    });
    expect(out).toBe(
      [
        "# Example Co",
        "",
        "> We make examples.",
        "",
        "Read this first.",
        "",
        "Contact: hi@example.com",
        "",
        "## Services",
        "",
        "- [Audit](https://example.com/services/audit/): Audits",
        "- [Web](https://example.com/services/web/): Websites",
        "",
        "## Extras",
        "",
        "- [SEO](https://example.com/services/extra/seo/)",
        "",
        "## Posts",
        "",
        "- [Hello](https://example.com/posts/hello.md)",
        "",
        "## Pages",
        "",
        "- [About](https://example.com/about/): Who we are",
        "- [Services](https://example.com/services/): All services",
        "",
      ].join("\n"),
    );
  });

  it("leaves out the intro and contact lines when the site has none", () => {
    const out = llmsTxt([page("/about/", { title: "About" })], {
      site: { ...site, email: undefined },
      sections: {},
    });
    expect(out).toBe(
      "# Example Co\n\n> We make examples.\n\n## Pages\n\n- [About](https://example.com/about/)\n",
    );
  });
});
