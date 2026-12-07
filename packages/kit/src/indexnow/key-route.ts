/** /<key>.txt: proves to IndexNow that the key belongs to this site. Added by kit() with a key. */
import type { APIRoute } from "astro";
import config from "virtual:@siratik/astro-kit/config";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(`${config.indexNow ? config.indexNow.key : ""}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
