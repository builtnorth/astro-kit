/** The site's resolved options, as kit() serves them to its routes and components. Sites get the
 * same declaration through the types kit() injects. */
declare module "virtual:@siratik/astro-kit/config" {
  const config: import("./options.ts").ResolvedOptions;
  export default config;
}

/** For the kit's own type check only: in a site, Astro generates the real module. */
declare module "astro:content" {
  export function getCollection(
    collection: never,
  ): Promise<{ id: string; body?: string; data: Record<string, unknown> }[]>;
  export function getEntry(
    collection: never,
    id: string,
  ): Promise<{ id: string; data: Record<string, unknown> } | undefined>;
}
