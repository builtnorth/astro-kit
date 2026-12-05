/**
 * Content collections. Each entry is a Markdown file in src/content/<collection>/. The schema
 * is checked at build time: a missing title, a short description or placeholder text fails it.
 * After changing content or a schema, if the dev server shows old data: stop it, delete
 * .astro/data-store.json, then start it again (deleting it first doesn't work).
 */
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** Text for meta descriptions and cards. Placeholder text is rejected. */
const description = z
  .string()
  .min(50)
  .max(160)
  .refine((s) => !/lorem ipsum|^TODO|TBD/i.test(s), "placeholder text");

const posts = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/posts" }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(3),
      description,
      published: z.coerce.date(),
      /** Defaults to the published date. */
      updated: z.coerce.date().optional(),
      image: image().optional(),
      imageAlt: z.string().optional(),
      /** Drafts build in dev only. */
      draft: z.boolean().default(false),
    }),
});

export const collections = { posts };
