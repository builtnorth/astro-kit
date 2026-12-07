import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { headersFile } from "../src/headers/headers.ts";
import * as workerModule from "../src/headers/worker.ts";
import worker, { withNonce } from "../src/headers/worker.ts";

/** The Worker as the kit writes it into a build for https://example.com. */
let live: typeof worker;
let liveModule: typeof workerModule;
let liveDir = "";

beforeAll(async () => {
  const source = await readFile(new URL("../src/headers/worker.ts", import.meta.url), "utf8");
  liveDir = await mkdtemp(join(tmpdir(), "astro-kit-worker-"));
  const file = join(liveDir, "worker.ts");
  await writeFile(file, source.replace('"__SITE_ORIGIN__"', JSON.stringify("https://example.com")));
  liveModule = (await import(pathToFileURL(file).href)) as typeof workerModule;
  live = liveModule.default;
});

afterAll(async () => {
  await rm(liveDir, { recursive: true, force: true });
});

const NONCE = "q2Vh8sJx0mRk3T1yZb7wLg==";
const CSP = "default-src 'self'; script-src 'self' 'sha256-abc='; object-src 'none'";

type Handlers = { element(el: { setAttribute(name: string, value: string): void }): void };

/** What the HTMLRewriter stand-in saw: the selector and the attributes set on a matched script. */
let rewrites: { selector: string; attributes: Record<string, string> }[] = [];

/**
 * HTMLRewriter exists only in the Workers runtime. This stand-in runs the element handler once,
 * as if the page had one matching script, and records what it set.
 */
class FakeRewriter {
  private selector = "";
  private handlers: Handlers | undefined;

  on(selector: string, handlers: Handlers): this {
    this.selector = selector;
    this.handlers = handlers;
    return this;
  }

  transform(response: Response): Response {
    const attributes: Record<string, string> = {};
    this.handlers?.element({ setAttribute: (name, value) => (attributes[name] = value) });
    rewrites.push({ selector: this.selector, attributes });
    return response;
  }
}

/** An ASSETS binding that serves `response` and keeps the requests it was given. */
function assets(response: Response) {
  const requests: Request[] = [];
  return {
    requests,
    env: {
      ASSETS: {
        fetch: async (request: Request) => {
          requests.push(request);
          return response;
        },
      },
    },
  };
}

const htmlPage = () =>
  new Response("<p>missing</p>", {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      ETag: '"abc"',
      "Last-Modified": "Mon, 01 Dec 2026 00:00:00 GMT",
    },
  });

const conditional = () =>
  new Request("https://example.com/missing", {
    headers: { "If-None-Match": '"abc"', "If-Modified-Since": "Mon, 01 Dec 2026 00:00:00 GMT" },
  });

beforeEach(() => {
  rewrites = [];
  vi.stubGlobal("HTMLRewriter", FakeRewriter);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("withNonce", () => {
  // The nonce lets Cloudflare's injected scripts run; nothing else in the policy may loosen or drop.
  it("puts the nonce first in script-src of the built policy and changes nothing else", () => {
    const file = headersFile([`<script>alert(1)</script>`], { thirdParties: ["hcaptcha"] });
    const csp = /^ {2}Content-Security-Policy: (.*)$/m.exec(file)?.[1];
    if (csp === undefined) throw new Error("built _headers has no Content-Security-Policy line");

    const out = withNonce(csp, NONCE);
    expect(out).toMatch(/(^|; )script-src 'nonce-q2Vh8sJx0mRk3T1yZb7wLg==' 'self' /);
    expect(out.replace(`'nonce-${NONCE}' `, "")).toBe(csp);
  });

  // A nonce on the wrong directive would leave script-src without it and Cloudflare's scripts blocked.
  it("adds the nonce only to the script-src directive, not to look-alike names or values", () => {
    const csp =
      "default-src 'self'; script-src-elem 'self'; script-src-attr 'none'; " +
      "img-src https://script-src.example; script-src 'self' 'sha256-abc='";
    expect(withNonce(csp, NONCE)).toBe(
      "default-src 'self'; script-src-elem 'self'; script-src-attr 'none'; " +
        `img-src https://script-src.example; script-src 'nonce-${NONCE}' 'self' 'sha256-abc='`,
    );
  });
});

describe("worker fetch", () => {
  // A 304 would pair the browser's cached page (old nonce) with a new header and block every
  // script; a reused or guessable nonce would let an injected script run.
  it("sends HTML in full with a fresh nonce in the header and on inline scripts, never cached", async () => {
    const first = assets(htmlPage());
    const res = await worker.fetch(conditional(), first.env);

    const forwarded = first.requests[0];
    expect(forwarded?.url).toBe("https://example.com/missing");
    expect(forwarded?.headers.get("If-None-Match")).toBeNull();
    expect(forwarded?.headers.get("If-Modified-Since")).toBeNull();

    expect(rewrites).toHaveLength(1);
    expect(rewrites[0]?.selector).toBe("script:not([src])");
    const nonce = rewrites[0]?.attributes.nonce ?? "";
    // 16 random bytes in base64.
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(atob(nonce)).toHaveLength(16);
    expect(res.headers.get("Content-Security-Policy")).toBe(
      `default-src 'self'; script-src 'nonce-${nonce}' 'self' 'sha256-abc='; object-src 'none'`,
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("ETag")).toBeNull();
    expect(res.headers.get("Last-Modified")).toBeNull();
    expect(res.status).toBe(404);

    await worker.fetch(conditional(), assets(htmlPage()).env);
    expect(rewrites[1]?.attributes.nonce).not.toBe(nonce);
  });

  it("returns non-HTML responses and responses without a CSP untouched on the live host", async () => {
    const image = new Response("png", {
      headers: { "Content-Type": "image/png", "Content-Security-Policy": CSP, ETag: '"img"' },
    });
    expect(await live.fetch(conditional(), assets(image).env)).toBe(image);

    const noCsp = new Response("<p>hi</p>", { headers: { "Content-Type": "text/html" } });
    expect(await live.fetch(conditional(), assets(noCsp).env)).toBe(noCsp);

    expect(rewrites).toHaveLength(0);
  });
});

describe("preview hosts", () => {
  const image = () => new Response("png", { headers: { "Content-Type": "image/png" } });
  const get = (url: string) => new Request(url);

  // A preview or workers.dev copy found by a crawler would compete with the live site in search.
  it("marks every response noindex on any host but the live one, pages and files alike", async () => {
    for (const url of ["https://site.workers.dev/missing", "http://127.0.0.1:8787/missing"]) {
      const page = await live.fetch(get(url), assets(htmlPage()).env);
      expect(page.headers.get("X-Robots-Tag"), url).toBe("noindex");
      expect(page.headers.get("Content-Security-Policy"), url).toMatch(/'nonce-/);
      const file = await live.fetch(get(url.replace("missing", "a.png")), assets(image()).env);
      expect(file.headers.get("X-Robots-Tag"), url).toBe("noindex");
      expect(file.headers.get("Content-Type")).toBe("image/png");
      expect(await file.text()).toBe("png");
    }
  });

  it("leaves the live host's responses without X-Robots-Tag", async () => {
    const page = await live.fetch(get("https://example.com/missing"), assets(htmlPage()).env);
    expect(page.headers.get("X-Robots-Tag")).toBeNull();
    const file = await live.fetch(get("https://example.com/a.png"), assets(image()).env);
    expect(file.headers.get("X-Robots-Tag")).toBeNull();
  });

  // The kit only writes the origin into the build's copy; the source itself must treat every
  // host as a preview, so a copy left unreplaced can't be mistaken for the live site.
  it("treats every host as a preview while the origin is still the placeholder", async () => {
    const source = await readFile(new URL("../src/headers/worker.ts", import.meta.url), "utf8");
    expect(source).toContain('const SITE_ORIGIN: string = "__SITE_ORIGIN__";');
    const page = await worker.fetch(get("https://example.com/missing"), assets(htmlPage()).env);
    expect(page.headers.get("X-Robots-Tag")).toBe("noindex");
  });
});

describe("module exports", () => {
  // The Workers runtime takes every export of the main module for a handler and refuses to
  // start on anything else (a string, a number, a plain object without fetch), so the whole
  // site would go down on deploy.
  it("exports only functions and a default handler with fetch, in the source and the build copy", () => {
    for (const [label, mod] of [
      ["source", workerModule],
      ["build copy", liveModule],
    ] as const) {
      const { default: handler, ...named } = mod as Record<string, unknown>;
      expect(typeof (handler as { fetch?: unknown }).fetch, `${label}: default.fetch`).toBe(
        "function",
      );
      for (const [name, value] of Object.entries(named))
        expect(typeof value, `${label}: export ${name}`).toBe("function");
    }
  });
});
