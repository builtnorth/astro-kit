/**
 * Rewrites `_headers` over a publish folder with the options its build saved:
 *   node <kit>/headers/cli.(ts|js) <dir>
 * For a deploy that adds files after the build (see bin/deploy-site.sh, DEPLOY_KEEP).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { HEADERS_FILE, writeHeaders } from "./write.ts";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: cli <publish folder>");
  process.exit(2);
}
const options = JSON.parse(await readFile(join(dir, HEADERS_FILE), "utf8"));
const count = await writeHeaders(dir, options);
console.log(`_headers rewritten over ${count} HTML files`);
