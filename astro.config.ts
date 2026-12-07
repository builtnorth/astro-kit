import kit from "@siratik/astro-kit";
import { defineConfig } from "astro/config";
import { site as siteInfo } from "./src/site.ts";

const site = process.env.SITE_URL || siteInfo.url;

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory", inlineStylesheets: "auto" },
  integrations: [
    // The kit's features: on unless turned off (headers, robots, sitemap, indexNow) or off
    // unless turned on (llmsTxt, markdown). The starter turns on both opt-ins to show them.
    kit({
      site: {
        name: siteInfo.name,
        url: siteInfo.url,
        description: siteInfo.description,
        email: siteInfo.email,
        social: siteInfo.social,
      },
      // Third parties the pages use; each adds only its own CSP sources.
      headers: { thirdParties: ["cloudflare-analytics", "hcaptcha", "web3forms"] },
      // Set per site: a key from `openssl rand -hex 16`, or indexNow: false.
      indexNow: true,
      llmsTxt: { sections: { "/posts/": "Posts" } },
      markdown: { collections: { posts: "/posts/" } },
    }),
  ],
  vite: {
    // Reached through the OrbStack hostname, not only localhost.
    server: { allowedHosts: true },
  },
});
