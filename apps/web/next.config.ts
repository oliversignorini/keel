import path from "node:path";

import { withContentCollections } from "@content-collections/next";
import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

import { buildContentSecurityPolicy } from "./lib/csp";

// Release tied to the git SHA — same source as the backend's SENTRY_RELEASE
// (config/settings/base.py). NEXT_PUBLIC_ vars are inlined at build
// time, so this has to be set here rather than read at runtime in the
// browser bundle (sentry.client.config.ts).
process.env.NEXT_PUBLIC_SENTRY_RELEASE ??=
  process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GIT_SHA || "dev";

const nextConfig: NextConfig = {
  // Traced, self-contained server bundle — what apps/web/Dockerfile's
  // runtime stage copies instead of the whole pnpm workspace install.
  // outputFileTracingRoot has to point at the monorepo root or the trace
  // stops at apps/web and misses the workspace packages below.
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),

  // @keel/ui ships TSX source, no build step of its own (a plain internal
  // workspace package) — Next transpiles it as part of this app's build.
  transpilePackages: ["@keel/ui"],

  // Dev only. Next 16 enforces what 15 only warned about: a dev request
  // whose Origin isn't the dev server's own host is treated as
  // cross-origin, its /_next assets and HMR socket are refused, and the
  // page then never hydrates — forms fall back to a native GET. Every
  // host in this project's dev and e2e setup is an lvh.me name
  // (.env.example's "Subdomain routing"), so they have to be listed.
  allowedDevOrigins: ["lvh.me", "*.lvh.me", "127.0.0.1"],

  // docs/adr/0002-auth-bff-shape.md: Django's own APPEND_SLASH redirects
  // `/api/v1/me` -> `/api/v1/me/`, and the generated client already
  // requests the trailing-slash form — but Next.js's own framework-level
  // trailing-slash redirect (`trailingSlash: false`'s default behaviour)
  // strips it right back off *before* the `/api/v1/[...path]` route
  // handler ever runs, so the two redirects fight forever. This is
  // exactly what `skipTrailingSlashRedirect` exists for (Next's own docs
  // name "acting as a reverse proxy" as the use case). Verified live:
  // without it, `GET /api/v1/me/` 308s to `/api/v1/me`, which the proxy
  // forwards slash-less, which Django 301s back to `/api/v1/me/` — an
  // infinite loop.
  skipTrailingSlashRedirect: true,

  // Security headers.
  // HSTS only over HTTPS — a plain-HTTP dev server would otherwise pin
  // itself into HTTPS-only in the browser, which is exactly the kind of
  // header that "only fails in production" cuts both ways on. next dev
  // always serves HTTP, so this is equivalent to "production only" here.
  async headers() {
    const csp = buildContentSecurityPolicy({
      sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      posthogHost: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      dev: process.env.NODE_ENV !== "production",
    });
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "Content-Security-Policy", value: csp },
    ];
    if (process.env.NODE_ENV === "production") {
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      });
    }
    return [{ source: "/:path*", headers }];
  },
};

// Wires apps/web/content-collections.ts into the Next.js build. Removing
// the marketing route group means dropping this wrapper too — see
// docs/marketing-removal.md.
//
// withContentCollections is async (it returns a Promise<NextConfig>), so
// this has to be awaited: spreading the promise itself produced a config
// with every one of nextConfig's keys missing, which is what the
// re-application of `headers`, `output` and friends here used to work
// around.
// An async default export, not a top-level `await`: Next compiles this
// file to CommonJS, where top-level await is a hard error.
const loadConfig = async (): Promise<NextConfig> => withContentCollections(nextConfig);

// Source-map upload needs SENTRY_AUTH_TOKEN/SENTRY_ORG/SENTRY_PROJECT —
// none exist for this project (.env.example). withSentryConfig degrades
// gracefully without them: the build still succeeds, just without
// resolved stack frames in Sentry — it does not fail the build or
// require credentials to exist.
export default async function config(): Promise<NextConfig> {
  return withSentryConfig(await loadConfig(), {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    silent: true,
    widenClientFileUpload: true,
    bundleSizeOptimizations: { excludeDebugStatements: true },
  });
}
