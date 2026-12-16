/**
 * Writes `<dir>/_headers` from every HTML file in a folder. The build calls it, and so can a
 * deploy that adds files after the build (pages published separately under one of the
 * site's `headers.paths`), so their inline scripts are hashed too.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { headersFile, sectionOf, type HeadersOptions } from "./headers.ts";

/** The headers options a build used, saved next to it for a later rewrite. Not served. */
export const HEADERS_FILE = ".siratik-headers.json";

export async function writeHeaders(dir: string, options: HeadersOptions): Promise<number> {
  const files = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith(".html"));
  const paths = Object.keys(options.paths ?? {});
  const html: string[] = [];
  const pathHtml: Record<string, string[]> = Object.fromEntries(paths.map((p) => [p, []]));
  for (const file of files) {
    const body = await readFile(join(dir, file), "utf8");
    const section = sectionOf(file, paths);
    (section ? pathHtml[section]! : html).push(body);
  }
  await writeFile(join(dir, "_headers"), headersFile(html, options, pathHtml));
  return files.length;
}
