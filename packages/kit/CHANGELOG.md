# Changelog

All notable changes. Versions follow [semver](https://semver.org): a site can take any minor
or patch update without changes; a major update says what to change.

## 0.1.0 (unreleased)

First version, extracted from brand-standard and make68.

### Features

- `securityHeaders()` Astro integration and `headersFile()`: strict CSP with inline-script
  hashes, security headers, immutable caching for `/_astro/*`. Third-party presets:
  Cloudflare Web Analytics, hCaptcha, Calendly, Web3Forms. The build fails on an unsafe
  source or a CSP line Cloudflare would drop.
- Nonce Worker (`worker.ts`), copied into the build by the integration.
- `Web3Form.astro`: Web3Forms form shell with a same-domain redirect check, a honeypot and
  lazy hCaptcha.
- `createSeo()` JSON-LD builders and `ldJson()`.
- `bin/deploy-site.sh`: build in Docker, commit to the orphan `site` branch, `--push`.
