/**
 * Content collections. Each entry is a Markdown file in src/content/<collection>/. The schema
 * is checked at build time: a missing title, a short description or placeholder text fails it.
 * The shared article fields come from the kit; add a collection's own fields after them.
 * After changing content or a schema, if the dev server shows old data: stop it, delete
 * .astro/data-store.json, then start it again (deleting it first doesn't work).
 */
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { articleFields } from "@siratik/astro-kit/content";

const posts = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/posts" }),
  schema: ({ image }) => z.object({ ...articleFields(image) }),
});

export const collections = { posts };
