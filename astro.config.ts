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
    // The kit's features: on unless turned off (headers, robots, sitemap, indexNow, links,
    // redirects, securityTxt) or off unless turned on (llmsTxt, markdown, icons). The starter
    // turns on the opt-ins to show them.
    kit({
      site: {
        name: siteInfo.name,
        url: siteInfo.url,
        description: siteInfo.description,
        email: siteInfo.email,
        social: siteInfo.social,
        // A business customers visit or that serves an area: its address, hours and the rest
        // go in the JSON-LD. organizationType then defaults to "LocalBusiness"; prefer the
        // closest subtype ("Plumber", "Restaurant"...).
        // business: {
        //   address: { street: "1 Main St", locality: "Town", region: "ME", postalCode: "04000", country: "US" },
        //   phone: "+1-555-555-0100",
        //   hours: [{ days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], opens: "09:00", closes: "17:00" }],
        //   areaServed: ["Town", "County"],
        // },
      },
      // Set per site: the icon image (square SVG, or PNG of 512px or more) and colours.
      icons: { source: "src/assets/logo.png" },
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
