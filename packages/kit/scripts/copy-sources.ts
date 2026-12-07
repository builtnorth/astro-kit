/**
 * After tsc: copies the files that ship as source into dist. The .astro components are
 * compiled by the site's Astro, so their imports of the kit's .ts modules point at the
 * compiled .js. worker.ts is copied into each site's build and compiled by Cloudflare.
 */
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const src = new URL("../src/", import.meta.url).pathname;
const dist = new URL("../dist/", import.meta.url).pathname;

for (const file of await readdir(src, { recursive: true })) {
  const to = join(dist, file);
  if (file.endsWith(".astro")) {
    const source = await readFile(join(src, file), "utf8");
    await mkdir(dirname(to), { recursive: true });
    await writeFile(to, source.replace(/(from "\.{1,2}\/[^"]+)\.ts"/g, '$1.js"'));
  } else if (file === join("headers", "worker.ts")) {
    await mkdir(dirname(to), { recursive: true });
    await copyFile(join(src, file), to);
  }
}
