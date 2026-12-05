import sitemap from "@astrojs/sitemap";
import { securityHeaders } from "@builtnorth/astro-kit";
import { defineConfig } from "astro/config";
import { noindex, site as siteInfo } from "./src/site.ts";

const site = process.env.SITE_URL || siteInfo.url;

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory", inlineStylesheets: "auto" },
  integrations: [
    sitemap({ filter: (page) => !noindex.some((path) => page === new URL(path, site).href) }),
    // Third parties the pages use; each adds only its own CSP sources. Writes dist/_headers
    // and copies the nonce Worker (dist/worker.ts).
    securityHeaders({ thirdParties: ["cloudflare-analytics", "hcaptcha", "web3forms"] }),
  ],
  vite: {
    // Reached through the OrbStack hostname, not only localhost.
    server: { allowedHosts: true },
  },
});
