/**
 * robots.txt. Every crawler shares the `*` group, so nothing is named just to be allowed:
 * a named group replaces `*` for that bot, and would drop its Disallow rules. The one named
 * group is opt-in: AI training crawlers asked to stay out entirely.
 */

/** Crawlers that collect training data, by their documented user agents. AI search crawlers
 * (OAI-SearchBot, Claude-SearchBot, PerplexityBot) aren't here: blocking them hides the site
 * from AI search answers. */
export const AI_TRAINING_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Meta-ExternalAgent",
] as const;

export function robotsTxt(o: {
  origin: string;
  disallow: string[];
  blockAiTraining: boolean;
  /** The sitemap's entry path ("/sitemap.xml"), or false for none. */
  sitemap: string | false;
  llmsTxt: boolean;
}): string {
  for (const path of o.disallow)
    if (/[\s#]/.test(path)) throw new Error(`@siratik/astro-kit robots: bad path "${path}"`);
  return [
    ...(o.llmsTxt
      ? [`# A plain-text guide to this site for AI tools: ${o.origin}/llms.txt`, ""]
      : []),
    "User-agent: *",
    ...(o.disallow.length ? o.disallow.map((p) => `Disallow: ${p}`) : ["Allow: /"]),
    "",
    ...(o.blockAiTraining
      ? [...AI_TRAINING_BOTS.map((bot) => `User-agent: ${bot}`), "Disallow: /", ""]
      : []),
    ...(o.sitemap ? [`Sitemap: ${o.origin}${o.sitemap}`, ""] : []),
  ].join("\n");
}
