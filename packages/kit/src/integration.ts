import { copyFile, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { headersFile, type HeadersOptions } from "./headers.ts";

/**
 * After the build: writes dist/_headers (security headers, with hashes of the built pages'
 * inline scripts) and copies the nonce Worker to dist/worker.ts, next to wrangler.jsonc; wrangler bundles it
 * at deploy.
 *
 *   integrations: [securityHeaders({ thirdParties: ["cloudflare-analytics", "hcaptcha"] })]
 */
export function securityHeaders(options: HeadersOptions = {}): AstroIntegration {
  return {
    name: "@builtnorth/astro-kit/security-headers",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const pages = (await readdir(root, { recursive: true })).filter((f) => f.endsWith(".html"));
        const html = await Promise.all(pages.map((f) => readFile(join(root, f), "utf8")));
        await writeFile(join(root, "_headers"), headersFile(html, options));
        await copyFile(
          fileURLToPath(new URL("./worker.ts", import.meta.url)),
          join(root, "worker.ts"),
        );
        logger.info(`_headers written (${pages.length} pages) and worker.ts copied`);
      },
    },
  };
}
