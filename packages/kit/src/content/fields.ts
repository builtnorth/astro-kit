/**
 * Fields for article-like collections (posts, guides, resources), to spread into a site's own
 * schema and extend there. They're the fields Head.astro and the Markdown versions read:
 *
 *   schema: ({ image }) => z.object({ ...articleFields(image), category: z.string() })
 */
import { z } from "astro/zod";

/** Text for meta descriptions and cards. Placeholder text is rejected. */
export const description = z
  .string()
  .min(50)
  .max(160)
  .refine((s) => !/lorem ipsum|^TODO|TBD/i.test(s), "placeholder text");

/** One question shown on the page, and given as FAQPage JSON-LD. Mark up only what's visible. */
export const faqItem = z.strictObject({ question: z.string().min(1), answer: z.string().min(1) });

/** `image` is the schema context's image(), so the site keeps its ImageMetadata type. */
export function articleFields<I extends z.ZodType>(image: () => I) {
  return {
    title: z.string().min(3),
    description,
    published: z.coerce.date(),
    /** The last real change to the text; it's the sitemap's lastmod. Defaults to published. */
    updated: z.coerce.date().optional(),
    image: image().optional(),
    imageAlt: z.string().optional(),
    /** Drafts build in dev only, and get no Markdown version. */
    draft: z.boolean().default(false),
    faq: z.array(faqItem).default([]),
  };
}
