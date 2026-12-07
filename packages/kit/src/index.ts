/**
 * kit(): the one integration a site adds. It checks the site's options, adds the routes and
 * build steps of each feature that's on, and gives the kit's components the options.
 *
 *   integrations: [kit({ site: { name, url, description }, headers: { thirdParties: ["hcaptcha"] } })]
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { readPages } from "./build/pages.ts";
import { headersFile } from "./headers/headers.ts";
import { llmsTxt } from "./llms/llms.ts";
import { resolveOptions, type KitOptions, type ResolvedOptions } from "./options.ts";
import { sitemapXml } from "./sitemap/sitemap.ts";

export type { KitOptions, ResolvedOptions } from "./options.ts";
export type { ThirdParty } from "./headers/headers.ts";

const NAME = "@siratik/astro-kit";
const VIRTUAL = "virtual:@siratik/astro-kit/config";
const RESOLVED = `\0${VIRTUAL}`;

/** What the deploy script needs from the build. Not served (see .assetsignore). */
export const DEPLOY_FILE = ".siratik-deploy";

/** The kit runs from its TypeScript source in the working copy and from compiled .js once
 * published, so its own modules have whichever extension this file has. */
const EXT = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
const route = (path: string) => new URL(`${path}${EXT}`, import.meta.url);

export default function kit(input: KitOptions): AstroIntegration {
  const options: ResolvedOptions = resolveOptions(input);

  return {
    name: NAME,
    hooks: {
      "astro:config:setup": ({ config, updateConfig, injectRoute, logger }) => {
        updateConfig({
          ...(config.site ? {} : { site: options.site.url }),
          vite: {
            plugins: [
              {
                name: `${NAME}/config`,
                resolveId: (id: string) => (id === VIRTUAL ? RESOLVED : undefined),
                load: (id: string) =>
                  id === RESOLVED ? `export default ${JSON.stringify(options)};` : undefined,
              },
            ],
          },
        });
        if (options.robots)
          injectRoute({ pattern: "/robots.txt", entrypoint: route("./robots/route") });
        if (options.markdown)
          injectRoute({ pattern: "/[...path].md", entrypoint: route("./markdown/route") });
        if (options.indexNow && options.indexNow.key)
          injectRoute({
            pattern: `/${options.indexNow.key}.txt`,
            entrypoint: route("./indexnow/key-route"),
          });
        if (options.indexNow && !options.indexNow.key)
          logger.warn(
            "indexNow is on but has no key, so deploys won't ping IndexNow. Set indexNow: { key } " +
              "(openssl rand -hex 16), or indexNow: false.",
          );
      },

      "astro:config:done": ({ injectTypes }) => {
        injectTypes({
          filename: "types.d.ts",
          content: `declare module "${VIRTUAL}" {\n  const config: import("${NAME}").ResolvedOptions;\n  export default config;\n}\n`,
        });
      },

      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const owned = [
          options.robots && "/robots.txt",
          options.sitemap && "/sitemap.xml",
          options.llmsTxt && "/llms.txt",
        ].filter(Boolean);
        const redirects = await readFile(join(root, "_redirects"), "utf8").catch(() => "");
        const clash = redirects
          .split("\n")
          .map((line) => line.trim().split(/\s+/)[0])
          .find((from) => from && owned.includes(from));
        if (clash)
          throw new Error(
            `${NAME}: _redirects redirects ${clash}, which the kit writes. Remove that line.`,
          );

        const pages = await readPages(root);
        const done: string[] = [];

        if (options.headers) {
          await writeFile(
            join(root, "_headers"),
            headersFile(
              pages.map((p) => p.html),
              options.headers,
            ),
          );
          await copyFile(
            fileURLToPath(new URL("./headers/worker.ts", import.meta.url)),
            join(root, "worker.ts"),
          );
          done.push(`_headers (${pages.length} pages)`, "worker.ts");
        }
        if (options.sitemap) {
          await writeFile(join(root, "sitemap.xml"), sitemapXml(pages, options.sitemap));
          done.push("sitemap.xml");
        }
        if (options.llmsTxt) {
          await writeFile(
            join(root, "llms.txt"),
            llmsTxt(pages, { site: options.site, ...options.llmsTxt }),
          );
          done.push("llms.txt");
        }

        await writeFile(
          join(root, DEPLOY_FILE),
          [
            `url=${options.site.url}`,
            `indexnow_key=${options.indexNow ? (options.indexNow.key ?? "") : ""}`,
            "",
          ].join("\n"),
        );
        const ignore = join(root, ".assetsignore");
        const listed = await readFile(ignore, "utf8").catch(() => "");
        if (!listed.split("\n").includes(DEPLOY_FILE))
          await writeFile(
            ignore,
            `${listed}${listed && !listed.endsWith("\n") ? "\n" : ""}${DEPLOY_FILE}\n`,
          );

        logger.info(`wrote ${done.join(", ") || "nothing"}`);
      },
    },
  };
}
