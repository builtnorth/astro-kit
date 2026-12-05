/** llms.txt (https://llmstxt.org): a plain summary of the site and its main pages for AI tools. */
import type { APIRoute } from "astro";
import { publishedPosts } from "../lib/posts.ts";
import { site } from "../site.ts";

export const GET: APIRoute = async () => {
  const link = (title: string, path: string, note?: string) =>
    `- [${title}](${site.url}${path})${note ? `: ${note}` : ""}`;
  const posts = await publishedPosts();
  const body = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    `Contact: ${site.email}.`,
    "",
    "## Pages",
    link("About", "/about/"),
    link("Contact", "/contact/"),
    "",
    "## Posts",
    ...posts.map((p) => link(p.data.title, `/posts/${p.id}/`, p.data.description)),
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
