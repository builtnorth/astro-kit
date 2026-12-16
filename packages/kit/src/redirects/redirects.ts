/**
 * Checks the site's `_redirects` (Cloudflare's format: `/from /to [status]`) after the build,
 * so a migration's redirect map can't ship broken: every line well formed, every target on the
 * site actually built, no chains (each one a wasted hop for people and crawlers), no loops, and
 * within Cloudflare's limits, past which it ignores the file.
 */
import { served } from "../build/pages.ts";

export interface Redirect {
  from: string;
  to: string;
  status: number;
  line: number;
}

const STATUSES = new Set([200, 301, 302, 303, 307, 308]);
/** Cloudflare's limits for Workers static assets. */
export const MAX_STATIC = 2000;
export const MAX_DYNAMIC = 100;
export const MAX_LINE = 1000;

/** A rule with a splat (*) or a placeholder (:name) matches many paths. */
const dynamic = (from: string) => /[*]|\/:[a-z]/i.test(from);
const internal = (to: string) => to.startsWith("/") && !to.startsWith("//");
const pathOf = (to: string) => to.replace(/[?#].*$/, "");

/** The rules in a `_redirects` file, and the lines that aren't rules. */
export function parseRedirects(text: string): { rules: Redirect[]; problems: string[] } {
  const rules: Redirect[] = [];
  const problems: string[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = i + 1;
    const body = raw.trim();
    if (!body || body.startsWith("#")) return;
    if (raw.length > MAX_LINE) problems.push(`line ${line}: longer than ${MAX_LINE} characters`);
    const [from = "", to = "", status = "302", ...rest] = body.split(/\s+/);
    if (!to || rest.length) {
      problems.push(`line ${line}: expected "/from /to [status]", got "${body}"`);
      return;
    }
    if (!from.startsWith("/")) problems.push(`line ${line}: "${from}" must start with /`);
    if (!internal(to) && !/^https?:\/\//.test(to))
      problems.push(`line ${line}: "${to}" must be a path or an http(s) URL`);
    if (!STATUSES.has(Number(status)))
      problems.push(`line ${line}: status ${status} isn't one of ${[...STATUSES].join(", ")}`);
    rules.push({ from, to, status: Number(status), line });
  });
  return { rules, problems };
}

/** Every problem with the site's `_redirects`, or none. */
export function checkRedirects(text: string, files: Set<string>, ignore: string[] = []): string[] {
  const { rules, problems } = parseRedirects(text);
  const sources = new Map<string, Redirect>();
  for (const r of rules) {
    if (dynamic(r.from)) continue;
    const first = sources.get(r.from);
    if (first)
      problems.push(`line ${r.line}: ${r.from} is already redirected on line ${first.line}`);
    else sources.set(r.from, r);
  }

  for (const r of rules) {
    const at = `line ${r.line}`;
    if (r.from === r.to) problems.push(`${at}: ${r.from} redirects to itself`);
    if (!internal(r.to) || /[*]|:[a-z]/i.test(r.to) || dynamic(r.from)) continue;
    const next = sources.get(pathOf(r.to));
    if (next && next !== r)
      problems.push(
        `${at}: ${r.from} -> ${r.to} -> ${next.to} is a chain; point ${r.from} at ${next.to}`,
      );
    else if (!served(pathOf(r.to), files) && !ignore.some((p) => pathOf(r.to).startsWith(p)))
      problems.push(
        `${at}: ${r.from} -> ${r.to}, which isn't in the build` +
          (served(`${pathOf(r.to)}/`, files) ? ` (the page is ${pathOf(r.to)}/)` : ""),
      );
  }

  const dynamicCount = rules.filter((r) => dynamic(r.from)).length;
  if (rules.length - dynamicCount > MAX_STATIC)
    problems.push(`${rules.length - dynamicCount} static rules; Cloudflare allows ${MAX_STATIC}`);
  if (dynamicCount > MAX_DYNAMIC)
    problems.push(
      `${dynamicCount} rules with * or :placeholders; Cloudflare allows ${MAX_DYNAMIC}`,
    );
  return problems;
}

/** Static internal redirects by source, for the link check. */
export function redirectMap(text: string): Map<string, string> {
  return new Map(
    parseRedirects(text)
      .rules.filter((r) => !dynamic(r.from))
      .map((r) => [r.from, r.to]),
  );
}
