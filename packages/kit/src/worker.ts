/**
 * Cloudflare Worker in front of the static site. The integration copies it into the build as
 * worker.ts, next to wrangler.jsonc (`"main": "worker.ts"`); wrangler bundles it at deploy.
 * For HTML pages only, it adds a fresh CSP nonce per request: to the script-src in the header
 * that `_headers` sets, and to every inline script in the page. Cloudflare reads the nonce from
 * the header and puts it on the scripts it injects (bot detection, Web Analytics), which no
 * fixed hash can allow. Everything else is served straight from the static files.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** The Workers runtime's streaming HTML rewriter (not in the DOM types). */
declare class HTMLRewriter {
  on(
    selector: string,
    handlers: { element(el: { setAttribute(name: string, value: string): void }): void },
  ): HTMLRewriter;
  transform(response: Response): Response;
}

/** Adds the nonce to script-src; the build's hashes and 'self' stay. */
export function withNonce(csp: string, nonce: string): string {
  return csp.replace(/(^|;\s*)script-src /, `$1script-src 'nonce-${nonce}' `);
}

function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // A page with a nonce must never come back as a 304: the browser would pair its cached
    // copy (old nonce) with the new header and block every script. So HTML is always sent in
    // full and not stored.
    const plain = new Request(request);
    plain.headers.delete("If-None-Match");
    plain.headers.delete("If-Modified-Since");
    const response = await env.ASSETS.fetch(plain);
    const csp = response.headers.get("Content-Security-Policy");
    if (!csp || !response.headers.get("Content-Type")?.startsWith("text/html")) return response;

    const nonce = newNonce();
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", withNonce(csp, nonce));
    headers.set("Cache-Control", "no-store");
    headers.delete("ETag");
    headers.delete("Last-Modified");
    const page = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
    return new HTMLRewriter()
      .on("script:not([src])", {
        element(el) {
          el.setAttribute("nonce", nonce);
        },
      })
      .transform(page);
  },
};
