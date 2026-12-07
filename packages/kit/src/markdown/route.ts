/**
 * /<section>/<id>.md for each entry of the collections named in `markdown.collections`, added
 * by kit(). Drafts (`draft: true`) get none.
 */
import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import config from "virtual:@siratik/astro-kit/config";
import { entryMarkdown, type MarkdownEntry } from "./markdown.ts";

export const prerender = true;

export const getStaticPaths = (async () => {
  if (!config.markdown) return [];
  const paths = [];
  for (const [collection, base] of Object.entries(config.markdown.collections)) {
    // Collection names come from the site's options, so the type can't be narrowed here.
    const entries = await getCollection(collection as never);
    for (const entry of entries as { id: string; body?: string; data: Record<string, unknown> }[]) {
      if (entry.data.draft === true) continue;
      paths.push({
        params: { path: `${base.slice(1)}${entry.id}` },
        props: { data: entry.data, body: entry.body ?? "", page: `${base}${entry.id}/` },
      });
    }
  }
  return paths;
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { data, body, page } = props as { data: MarkdownEntry; body: string; page: string };
  const text = entryMarkdown(data, body, {
    pageUrl: new URL(page, config.site.url).href,
    origin: config.site.url,
    author: config.site.name,
  });
  return new Response(text, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
};
