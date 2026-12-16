/**
 * llms.txt (https://llmstxt.org) from the built pages: the site's summary, then every
 * indexable page with its description, grouped by section. A page with a Markdown version
 * links to that instead, since it's the version made for machines. Opt-in: no AI provider
 * documents reading llms.txt, so it's for sites that want it.
 */
import { indexable, type BuiltPage } from "../build/pages.ts";

export function llmsTxt(
  pages: BuiltPage[],
  o: {
    site: { name: string; url: string; description: string; email?: string };
    intro?: string;
    sections: Record<string, string>;
    /** Paths whose pages stay out ("/legal/"): the page itself and everything under it. */
    exclude?: string[];
  },
): string {
  const suffix = ` | ${o.site.name}`;
  // Longest prefix first, so "/services/extra/" wins over "/services/".
  const prefixes = Object.keys(o.sections).sort((a, b) => b.length - a.length);
  const groups = new Map<string, string[]>([
    ...Object.values(o.sections).map((h): [string, string[]] => [h, []]),
    ["Pages", []],
  ]);
  for (const page of indexable(pages)) {
    const path = new URL(page.canonical).pathname;
    if (path === "/" || (o.exclude ?? []).some((p) => path.startsWith(p))) continue;
    const title = (page.title ?? path).replace(suffix, "");
    const href = page.markdown ? new URL(page.markdown, o.site.url).href : page.canonical;
    const prefix = prefixes.find((p) => path.startsWith(p) && path !== p);
    const heading = prefix ? o.sections[prefix]! : "Pages";
    groups
      .get(heading)!
      .push(`- [${title}](${href})${page.description ? `: ${page.description}` : ""}`);
  }
  return [
    `# ${o.site.name}`,
    "",
    `> ${o.site.description}`,
    "",
    ...(o.intro ? [o.intro, ""] : []),
    ...(o.site.email ? [`Contact: ${o.site.email}`, ""] : []),
    ...[...groups].flatMap(([heading, lines]) =>
      lines.length ? [`## ${heading}`, "", ...lines.sort(), ""] : [],
    ),
  ].join("\n");
}
