/**
 * The Markdown version of a content entry, served next to its page (/posts/<id>.md): the text
 * as written, with links made absolute and images as their alt text. Opt-in: coding agents and
 * some AI tools fetch it; search engines don't need it.
 */

export interface MarkdownEntry {
  title: string;
  description?: string;
  published?: Date;
  updated?: Date;
  faq?: { question: string; answer: string }[];
}

export function entryMarkdown(
  entry: MarkdownEntry,
  body: string,
  o: { pageUrl: string; origin: string; author: string },
): string {
  const text = body
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => (alt ? `_Image: ${alt}_` : ""))
    .replace(/\]\((\/[^)\s]*)\)/g, (_, href: string) => `](${new URL(href, o.origin).href})`)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const date = entry.updated ?? entry.published;
  const faq = entry.faq ?? [];
  return [
    `# ${entry.title}`,
    "",
    ...(entry.description ? [`> ${entry.description}`, ""] : []),
    `- Web page: ${o.pageUrl}`,
    `- By ${o.author}`,
    ...(date ? [`- Updated: ${date.toISOString().slice(0, 10)}`] : []),
    "",
    text,
    "",
    ...(faq.length
      ? ["## Common questions", "", ...faq.flatMap((f) => [`### ${f.question}`, "", f.answer, ""])]
      : []),
  ].join("\n");
}
