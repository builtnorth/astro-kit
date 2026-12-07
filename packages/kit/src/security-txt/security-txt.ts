/**
 * /.well-known/security.txt (RFC 9116): where to report a vulnerability. Expires is required
 * and at most a year out, so it's set a year from the build; a site not rebuilt for a year
 * says, correctly, that its contact may be stale.
 */
export function securityTxt(o: {
  origin: string;
  contact: string[];
  policy?: string;
  language: string;
  now: Date;
}): string {
  const expires = new Date(o.now.getTime() + 365 * 24 * 60 * 60 * 1000);
  return [
    ...o.contact.map((c) => `Contact: ${c}`),
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    ...(o.policy ? [`Policy: ${o.policy}`] : []),
    `Preferred-Languages: ${o.language.split("-")[0]}`,
    `Canonical: ${o.origin}/.well-known/security.txt`,
    "",
  ].join("\n");
}
