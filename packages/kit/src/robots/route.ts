/** /robots.txt, added by kit() unless `robots: false`. */
import type { APIRoute } from "astro";
import config from "virtual:@siratik/astro-kit/config";
import { robotsTxt } from "./robots.ts";

export const prerender = true;

export const GET: APIRoute = () => {
  const robots = config.robots || { disallow: [], blockAiTraining: false };
  return new Response(
    robotsTxt({
      origin: config.site.url,
      ...robots,
      sitemap: config.sitemap !== false,
      llmsTxt: config.llmsTxt !== false,
    }),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
};
