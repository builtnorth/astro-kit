# Dev and QA images for the site. Everything (install, dev server, build, QA) runs in these
# containers; nothing needs Node or pnpm on the Mac.

# Install, dev server and build. git and CA certificates: sites install the kit from GitHub.
FROM node:26-bookworm-slim AS dev
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@12.18.0
USER node
WORKDIR /app

# QA: Playwright's Chromium with its system libraries. The version must match @playwright/test
# in package.json. UTF-8 locale so Chromium can read paths with non-ASCII characters.
FROM node:26-bookworm AS qa
ENV LANG=C.UTF-8 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm install -g pnpm@12.18.0 \
 && npx -y playwright@1.65.2 install --with-deps chromium \
 && chmod -R a+rx /ms-playwright
USER node
WORKDIR /app
