/**
 * Site-wide details: one place for the name, contact info, menus, forms and noindex pages.
 * astro.config.ts passes the name, URL, description, email and profiles to the kit.
 * Change everything marked "set per site" when starting a new site. scripts/deploy-site.sh
 * refuses to publish while the URL or the form key is still a placeholder.
 */

export interface NavLink {
  label: string;
  href: string;
}

export interface NavItem extends NavLink {
  /** Shows as a button instead of a plain link. */
  button?: boolean;
}

export const site = {
  /** Set per site. */
  name: "Example Site",
  /** Set per site: the live origin, no trailing slash. Never a dev or preview host. */
  url: "https://example.com",
  /** Set per site: one or two sentences, used for meta descriptions and llms.txt. */
  description:
    "A starting point for Built North Astro sites: fast static pages, a strict security policy, and accessible components.",
  email: "hello@example.com",
  social: [] as { label: string; href: string }[],
  /**
   * Web3Forms (free plan). The access key is public by design: it's in the page's HTML and
   * only says which inbox gets the email. Set per site, then turn on hCaptcha for the key in
   * the Web3Forms dashboard.
   */
  forms: {
    accessKey: "00000000-0000-0000-0000-000000000000",
  },
  builtBy: { label: "Built North", href: "https://builtnorth.co/" },
} as const;

export const mainNav: NavItem[] = [
  { label: "About", href: "/about/" },
  { label: "Posts", href: "/posts/" },
  { label: "Contact", href: "/contact/", button: true },
];

export const footerNav: NavLink[] = [
  { label: "About", href: "/about/" },
  { label: "Posts", href: "/posts/" },
  { label: "Contact", href: "/contact/" },
  { label: "llms.txt", href: "/llms.txt" },
];

/**
 * Pages kept out of search, which nothing links to: each passes `noindex` to Base.astro (which
 * also keeps it out of the sitemap), and this list lets the QA suite find and check them.
 */
export const noindex = ["/404/", "/form-error/", "/contact/thanks/"];
