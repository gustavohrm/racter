# @racter/web

The browser host: a Vite build of [`@racter/app`](../../packages/app), served from an assets-only Cloudflare Worker at `racter.app`. No server code runs; Cloudflare hands out files and the browser does the rest.

## Scripts

Run from the repository root with `pnpm --filter @racter/web <script>`:

| Script           | Does                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `dev`            | Starts the Vite dev server.                                                                                               |
| `build`          | Builds the app into `dist/`.                                                                                              |
| `preview`        | Serves the built app with Vite.                                                                                           |
| `preview:worker` | Builds, then serves it through a local Worker, with the headers and routing of the real one.                              |
| `deploy`         | Builds and deploys to Cloudflare. A release; [Contributing](../../CONTRIBUTING.md#releasing) has the rules.               |
| `deploy:own`     | Builds and deploys a copy to your own Cloudflare account, as [Self-hosting](../../docs/guides/self-hosting.md) describes. |
| `deploy:check`   | Builds and validates the deploy without sending it.                                                                       |

## Files

- `src/index.html` and `src/main.tsx`: the page and the entry point that renders the app.
- `src/public/_headers`: the security headers on every response. [Security](../../docs/guidelines/security.md#foreign-script) says why the content security policy is this strict, and `src/headers.test.ts` keeps it in line with the provider list.
- `src/public/manifest.json`: what a browser needs to [install Racter](../../docs/architecture.md#installing). `pnpm assets` writes the icons it names, and `src/manifest.test.ts` checks that they match.
- `wrangler.jsonc`: the Worker configuration, for your own copy and, under `production`, for `racter.app`.
- `Caddyfile`: the same site on a server of your own.
