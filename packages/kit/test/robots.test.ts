import { describe, expect, it } from "vitest";
import { AI_TRAINING_BOTS, robotsTxt } from "../src/robots/robots.ts";

const origin = "https://example.com";
const base = {
  origin,
  disallow: [],
  blockAiTraining: false,
  sitemap: false as string | false,
  llmsTxt: false,
};

/** Every group in the file: its user agents and its rules. */
function groups(txt: string) {
  return txt
    .split(/\n\n+/)
    .map((block) => block.split("\n").filter((l) => l && !l.startsWith("#")))
    .filter((lines) => lines.some((l) => l.startsWith("User-agent:")))
    .map((lines) => ({
      agents: lines.filter((l) => l.startsWith("User-agent:")).map((l) => l.slice(12)),
      rules: lines.filter((l) => !l.startsWith("User-agent:")),
    }));
}

describe("robotsTxt", () => {
  // A named group replaces `*` for that crawler, so naming one "to allow it" would drop
  // every Disallow rule for it.
  it("writes one * group: Allow when nothing is disallowed, else one Disallow per path", () => {
    expect(groups(robotsTxt(base))).toEqual([{ agents: ["*"], rules: ["Allow: /"] }]);
    expect(groups(robotsTxt({ ...base, disallow: ["/drafts/", "/tmp/"] }))).toEqual([
      { agents: ["*"], rules: ["Disallow: /drafts/", "Disallow: /tmp/"] },
    ]);
  });

  // Blocking an AI search or regular search crawler would hide the site from search results.
  it("blocks only the AI training crawlers, in one extra group", () => {
    expect([...AI_TRAINING_BOTS].sort()).toEqual(
      [
        "GPTBot",
        "ClaudeBot",
        "Google-Extended",
        "Applebot-Extended",
        "CCBot",
        "Meta-ExternalAgent",
      ].sort(),
    );
    const txt = robotsTxt({ ...base, disallow: ["/drafts/"], blockAiTraining: true });
    expect(groups(txt)).toEqual([
      { agents: ["*"], rules: ["Disallow: /drafts/"] },
      { agents: [...AI_TRAINING_BOTS], rules: ["Disallow: /"] },
    ]);
    for (const bot of [
      "OAI-SearchBot",
      "Claude-SearchBot",
      "PerplexityBot",
      "Bingbot",
      "Googlebot",
    ])
      expect(txt.toLowerCase()).not.toContain(bot.toLowerCase());
  });

  it("points to the sitemap and llms.txt on the origin only when they're on", () => {
    const txt = robotsTxt({ ...base, sitemap: "/sitemap.xml", llmsTxt: true });
    expect(txt.split("\n")[0]).toMatch(/^# .*https:\/\/example\.com\/llms\.txt$/);
    expect(txt).toContain("\nSitemap: https://example.com/sitemap.xml\n");
    expect(robotsTxt(base)).not.toMatch(/Sitemap:|llms\.txt/);
  });

  // A path with whitespace or # would end the rule early or comment it out: a page meant to
  // be blocked would be crawled.
  it("throws for a disallow path with whitespace or #", () => {
    for (const path of ["/a b/", "/a\tb/", "/a\nUser-agent: x", "/a#b"])
      expect(() => robotsTxt({ ...base, disallow: [path] }), JSON.stringify(path)).toThrow(
        /bad path/,
      );
  });
});
