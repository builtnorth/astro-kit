/**
 * kit(): the one integration a site adds. It checks the site's options, adds the routes and
 * build steps of each feature that's on, and gives the kit's components the options.
 *
 *   integrations: [kit({ site: { name, url, description }, headers: { thirdParties: ["hcaptcha"] } })]
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { readFiles, readPages } from "./build/pages.ts";
import { HEADERS_FILE, writeHeaders } from "./headers/write.ts";
import { ICON_FILES, writeIcons } from "./icons/icons.ts";
import { checkLinks } from "./links/links.ts";
import { llmsTxt } from "./llms/llms.ts";
import { resolveOptions, type KitOptions, type ResolvedOptions } from "./options.ts";
import { checkRedirects, redirectMap } from "./redirects/redirects.ts";
import { securityTxt } from "./security-txt/security-txt.ts";
import { sitemapFiles } from "./sitemap/sitemap.ts";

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
  const securityContact = !options.securityTxt
    ? []
    : options.securityTxt.contact.length
      ? options.securityTxt.contact
      : options.site.email
        ? [`mailto:${options.site.email}`]
        : [];
  let iconSource: string | undefined;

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
        if (options.securityTxt && !securityContact.length)
          logger.warn(
            "securityTxt is on but has no contact, so there's no security.txt. Set site.email, " +
              "securityTxt: { contact }, or securityTxt: false.",
          );
        if (options.icons) {
          iconSource = fileURLToPath(new URL(options.icons.source, config.root));
          if (!existsSync(iconSource))
            throw new Error(`${NAME}: icons.source ${options.icons.source} doesn't exist`);
        }
      },

      "astro:config:done": ({ injectTypes }) => {
        injectTypes({
          filename: "types.d.ts",
          content: `declare module "${VIRTUAL}" {\n  const config: import("${NAME}").ResolvedOptions;\n  export default config;\n}\n`,
        });
      },

      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        // Every file the sitemap may write, so _redirects can't take one over.
        const sitemapOwned = !options.sitemap
          ? []
          : Object.keys(options.sitemap.groups).length
            ? [
                options.sitemap.index,
                "sitemap-pages.xml",
                ...Object.values(options.sitemap.groups).map((n) => `sitemap-${n}.xml`),
              ]
            : ["sitemap.xml"];
        const owned = [
          options.robots && "/robots.txt",
          ...sitemapOwned.map((f) => `/${f}`),
          options.llmsTxt && "/llms.txt",
          ...(options.icons ? [...ICON_FILES, "icon.svg"].map((f) => `/${f}`) : []),
          securityContact.length > 0 && "/.well-known/security.txt",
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
          const count = await writeHeaders(root, options.headers);
          await writeFile(join(root, HEADERS_FILE), JSON.stringify(options.headers));
          const worker = await readFile(
            fileURLToPath(new URL("./headers/worker.ts", import.meta.url)),
            "utf8",
          );
          await writeFile(
            join(root, "worker.ts"),
            worker.replace('"__SITE_ORIGIN__"', JSON.stringify(options.site.url)),
          );
          done.push(`_headers (${count} pages)`, "worker.ts");
        }
        if (options.sitemap) {
          const files = sitemapFiles(pages, options.sitemap, options.site.url);
          for (const [file, body] of Object.entries(files)) await writeFile(join(root, file), body);
          done.push(...Object.keys(files));
        }
        if (options.llmsTxt) {
          await writeFile(
            join(root, "llms.txt"),
            llmsTxt(pages, { site: options.site, ...options.llmsTxt }),
          );
          done.push("llms.txt");
        }
        if (options.icons && iconSource)
          done.push(
            ...(await writeIcons(root, iconSource, { name: options.site.name, ...options.icons })),
          );
        if (options.securityTxt && securityContact.length) {
          await mkdir(join(root, ".well-known"), { recursive: true });
          await writeFile(
            join(root, ".well-known", "security.txt"),
            securityTxt({
              origin: options.site.url,
              contact: securityContact,
              policy: options.securityTxt.policy,
              language: options.site.language,
              now: new Date(),
            }),
          );
          done.push(".well-known/security.txt");
        }

        if (options.links || options.redirects) {
          const files = await readFiles(root);
          const problems = [
            ...(options.redirects
              ? checkRedirects(redirects, files, options.redirects.ignore).map(
                  (p) => `_redirects ${p}`,
                )
              : []),
            ...(options.links
              ? checkLinks(pages, {
                  origin: options.site.url,
                  files,
                  redirects: redirectMap(redirects),
                  ignore: options.links.ignore,
                })
              : []),
          ];
          if (problems.length)
            throw new Error(
              `${NAME}: ${problems.length} broken link(s) or redirect(s)\n  ${problems.join("\n  ")}`,
            );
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
        const missing = [DEPLOY_FILE, HEADERS_FILE].filter((f) => !listed.split("\n").includes(f));
        if (missing.length)
          await writeFile(
            ignore,
            `${listed}${listed && !listed.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`,
          );

        logger.info(`wrote ${done.join(", ") || "nothing"}`);
      },
    },
  };
}
