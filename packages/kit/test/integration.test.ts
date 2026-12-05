import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { securityHeaders } from "../src/integration.ts";
import { headersFile } from "../src/headers.ts";

// Hashes worked out outside the code under test (openssl dgst -sha256 -binary | base64).
const HOME = "'sha256-xX5WPT0dSmq0NIUksY1VUDaZzaaaSyuwfsd2jufMTrs='"; // window.home=1
const NESTED = "'sha256-82te0krBgmamEyKO/wlXSFE7c0aFCJs4jRP+rBtmugw='"; // window.nested=1

let root = "";

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe("securityHeaders", () => {
  // A page the hook misses (nested ones included) has its inline scripts blocked in production;
  // a missing worker.ts leaves the deploy without the nonce Worker (wrangler bundles it).
  it("hashes every built page, writes _headers and copies the worker into the build", async () => {
    root = await mkdtemp(join(tmpdir(), "astro-kit-"));
    const pages: Record<string, string> = {
      "index.html": "<script>window.home=1</script>",
      "about.html": "<p>about</p>",
      "blog/post/index.html": "<script>window.nested=1</script>",
    };
    for (const [file, html] of Object.entries(pages)) {
      await mkdir(join(root, file, ".."), { recursive: true });
      await writeFile(join(root, file), html);
    }
    // Not a page: its text must not be hashed.
    await mkdir(join(root, "_astro"));
    await writeFile(join(root, "_astro", "app.js"), "<script>alert(1)</script>");

    const options = { thirdParties: ["calendly" as const] };
    const hook = securityHeaders(options).hooks["astro:build:done"];
    if (!hook) throw new Error("no astro:build:done hook");
    const info = vi.fn();
    await hook({ dir: pathToFileURL(`${root}/`), logger: { info } } as unknown as Parameters<
      typeof hook
    >[0]);

    const written = await readFile(join(root, "_headers"), "utf8");
    expect(written).toBe(headersFile(Object.values(pages), options));
    expect(written).toContain(`script-src 'self' ${NESTED} ${HOME};`);
    expect(written).toContain("frame-src https://calendly.com;");

    const worker = fileURLToPath(new URL("../src/worker.ts", import.meta.url));
    expect(await readFile(join(root, "worker.ts"), "utf8")).toBe(await readFile(worker, "utf8"));

    expect(info).toHaveBeenCalledWith(expect.stringContaining("3 pages"));
  });
});
