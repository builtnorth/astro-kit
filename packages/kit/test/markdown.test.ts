import { describe, expect, it } from "vitest";
import { entryMarkdown } from "../src/markdown/markdown.ts";

const o = {
  pageUrl: "https://example.com/posts/hello/",
  origin: "https://example.com",
  author: "Example Co",
};

describe("entryMarkdown", () => {
  // The file is read away from the site: relative links break there, and image syntax
  // without the image is noise.
  it("writes the header, the body with absolute links and image alt text, then the FAQ", () => {
    const body =
      "\nIntro with ![A chart](/img/chart.png) and ![](/img/spacer.png).\n\n\n\n" +
      "See [services](/services/) or [elsewhere](https://other.example/x) or [anchor](#top).\n\n";
    const out = entryMarkdown(
      {
        title: "Hello",
        description: "A first post.",
        published: new Date("2026-01-02T00:00:00Z"),
        updated: new Date("2026-03-04T00:00:00Z"),
        faq: [{ question: "Why?", answer: "Because." }],
      },
      body,
      o,
    );
    expect(out).toBe(
      [
        "# Hello",
        "",
        "> A first post.",
        "",
        "- Web page: https://example.com/posts/hello/",
        "- By Example Co",
        "- Updated: 2026-03-04",
        "",
        "Intro with _Image: A chart_ and .",
        "",
        "See [services](https://example.com/services/) or [elsewhere](https://other.example/x) or [anchor](#top).",
        "",
        "## Common questions",
        "",
        "### Why?",
        "",
        "Because.",
        "",
      ].join("\n"),
    );
  });

  it("falls back to the published date and leaves out what the entry doesn't have", () => {
    const published = new Date("2026-01-02T00:00:00Z");
    expect(entryMarkdown({ title: "Hi", published, faq: [] }, "Body", o)).toBe(
      "# Hi\n\n- Web page: https://example.com/posts/hello/\n- By Example Co\n- Updated: 2026-01-02\n\nBody\n",
    );
    expect(entryMarkdown({ title: "Hi" }, "Body", o)).not.toContain("Updated:");
  });
});
