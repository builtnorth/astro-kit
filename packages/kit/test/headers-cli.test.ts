import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { headersFile } from "../src/headers/headers.ts";

// Hashes worked out outside the code under test (openssl dgst -sha256 -binary | base64).
const ALERT = "'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='"; // alert(1)
const LOG = "'sha256-3xqCEfNrbhQLAZy5uSLzJ9hNthXm1py/K8hqI37Cvoc='"; // console.log("a")

const CLI = fileURLToPath(new URL("../src/headers/cli.ts", import.meta.url));

let dir = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "astro-kit-headers-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("headers cli", () => {
  // A deploy that publishes an app under a section after the build must rehash every page,
  // nested ones included, or the app's inline scripts are blocked in production.
  it("rewrites _headers from every HTML file with the options the build saved", async () => {
    const options = {
      thirdParties: [],
      sources: {},
      paths: { "/apps/": { csp: { "default-src": ["'self'"] }, headers: {} } },
    };
    const site = "<html><body><script>alert(1)</script></body></html>";
    const app = '<html><body><script>console.log("a")</script></body></html>';
    await mkdir(join(dir, "apps", "x"), { recursive: true });
    await writeFile(join(dir, "index.html"), site);
    await writeFile(join(dir, "apps", "x", "index.html"), app);
    await writeFile(join(dir, "_headers"), "stale");
    await writeFile(join(dir, ".siratik-headers.json"), JSON.stringify(options));

    const out = execFileSync(process.execPath, [CLI, dir], { encoding: "utf8" });
    expect(out).toContain("over 2 HTML files");

    const file = await readFile(join(dir, "_headers"), "utf8");
    expect(file).toBe(headersFile([site], options, { "/apps/": [app] }));
    const [siteBlock = "", appBlock = ""] = file.split("\n/apps/*\n");
    expect(siteBlock).toContain(`script-src 'self' ${ALERT};`);
    expect(siteBlock).not.toContain(LOG);
    expect(appBlock).toContain(`script-src ${LOG}\n`);
  });
});
