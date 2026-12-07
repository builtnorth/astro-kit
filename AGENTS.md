# Rules for agents

These apply in the astro-kit working copy and in every site started from it. Sites are coded
entirely by agents, so follow them without being reminded.

## Working

- Everything runs in Docker Compose. Never run pnpm or Node on the Mac. The deploy and
  new-site scripts are the exceptions: they run on the Mac and use Docker themselves.
- Security first, then performance. Keep each change small and simple.
- Build from components. Never hand-build a second version of something that exists. When
  more than one site needs a behaviour, it belongs in `packages/kit` (working copy only).
- Before calling anything done, run `docker compose run --rm qa pnpm verify` and look at the
  screenshots in `qa-report/` at phone and desktop widths. Passing checks isn't enough.
- Questions go in the project's review notes (`tasks/`); don't stop work for them.

## UI

- No emoji (icons are fine), no left accent bars, no gradients (not even a radio dot), no gray
  page heroes. Every control must actually work.
- Mobile-first: write the narrow layout first, then add `min-width` media queries.
- Buttons use the shared classes (`btn`, `btn-secondary`, `btn-sm`, `btn-lg`). Override size
  only, never colours, so every button hovers the same way.
- Animate with `transform` and colours, not `padding` or layout properties.
- A card that links somewhere is one `<a>` (see `src/components/Card.astro`). Never stretch a
  link over a card with `::after`: it only covers the nearest positioned ancestor.

## Accessibility

- WCAG 2.2 AA with margin: body text 5:1 or more, not just 4.5:1. axe passing isn't enough.
  Hover and fade states must still pass.
- Dropdowns and tooltips open on hover and focus, stay open while hovered, and close on
  Escape. A mobile menu makes the rest of the page `inert` while open.

## Security and third parties

- The CSP comes from `kit({ headers })` in `astro.config.ts`. Turn on only the third
  parties a page needs; add sources there, never by loosening the policy elsewhere.
- No third-party scripts beyond what a page needs. Captcha scripts load only near a form
  (the kit's `Form` does this when the site passes `captcha`).
- Forms: the kit's `Form` is plumbing only (action, honeypot, optional captcha). Which
  endpoint and captcha a site uses is that site's choice. Never put secrets in the repo;
  public form keys that belong in the HTML are the exception.

## Commits

- `type(scope): description`: lowercase type (`feat`, `fix`, `docs`, `style`, `refactor`,
  `perf`, `chore`), no space before the colon. The scope names a part of the code (`ui`,
  `forms`, `seo`), never the repo. `feat!:` or `BREAKING CHANGE:` for breaking changes.
- No co-author lines and no mention of AI tools. Use `git commit -F -` for long messages.
- In site repos, commit and push freely. If a push is blocked, stop and say so; don't work
  around it.

## Traps (each has cost real time)

- Astro's content cache goes stale after content or schema changes: stop the dev server,
  delete `.astro/data-store.json`, then start it (deleting first doesn't work).
- Scoped styles don't reach rendered Markdown; use `:global()`.
- Margins collapse between siblings; sections use `display: flow-root` (`.section` does).
- Markdown task lists (`- [ ]`) render as unlabelled checkboxes; use plain bullets.
- A regex edit can hit a same-named prop on another component. Check the diff.
