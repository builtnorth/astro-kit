import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headersFile } from "../src/headers/headers.ts";
import worker, { withNonce } from "../src/headers/worker.ts";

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

  it("returns non-HTML responses and responses without a CSP untouched", async () => {
    const image = new Response("png", {
      headers: { "Content-Type": "image/png", "Content-Security-Policy": CSP, ETag: '"img"' },
    });
    expect(await worker.fetch(conditional(), assets(image).env)).toBe(image);

    const noCsp = new Response("<p>hi</p>", { headers: { "Content-Type": "text/html" } });
    expect(await worker.fetch(conditional(), assets(noCsp).env)).toBe(noCsp);

    expect(rewrites).toHaveLength(0);
  });
});
