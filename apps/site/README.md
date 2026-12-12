# svarness.com

The landing page and the docs, built with SvelteKit and
`@sveltejs/adapter-static` into `apps/site/build/`, every page
prerendered. Private: not part of the published `svarness` package.

```sh
pnpm run --filter @svarness/site dev       # http://localhost:5250
pnpm run --filter @svarness/site build     # writes apps/site/build
pnpm run --filter @svarness/site preview   # serves the build on 5250
pnpm run --filter @svarness/site test
```

## Where the content comes from

- Docs: the repository's `docs/*.md`, compiled by mdsvex in place
  (`$repo/docs` in `vite.config.ts`; `src/lib/server/docs.ts`,
  `src/lib/docs/documents.ts`). A page without a `description` in its
  front matter is not published, the same rule as the `svarness_docs`
  tool (`list_docs` in `packages/model/src/tools/docs.ts`). The
  sidebar order is `src/lib/docs/groups.ts`; a published doc missing
  from it fails `src/lib/server/docs.test.ts`.
- Links to published docs become `/docs/<page>`. For other relative
  links, `vite.config.ts` checks that the target exists locally before
  `src/lib/docs/links.ts` links to it on GitHub.
- Images: `assets/` at the repository root (`src/lib/brand.ts`).
- Share cards: one per page and doc, drawn at build time with WASM
  Resvg in JetBrains Mono and Neon Afterglow (`src/lib/og/cards.ts`,
  `src/lib/server/og/render.ts`) and served at `/og/<slug>.png`.
  `seo.svelte` writes the meta tags with svead.
- Colours: the app's themes from `@svarness/view`
  (`src/lib/server/themes.ts`); the picker in the header switches
  them.
- Landing copy: `src/lib/messaging/landing.ts`. The showreel and most
  features play a live reel (`apps/reels`); each shows its still, or
  an HTML mock (`src/lib/components/landing/`) before stills exist,
  until the reel loads, and plays only while near the screen. `build`
  builds the reels first; run
  `pnpm run --filter @svarness/reels build` once before `dev`.
- Machine files: `/llms.txt`, `/llms-full.txt`, `/sitemap.xml`,
  `/robots.txt`, and each doc as markdown at `/docs/<page>.md`
  (`src/lib/server/machine-files.ts`). Every page links to `/llms.txt`
  in its head.
- Structured data: JSON-LD from `src/lib/structured-data.ts`, written
  by svead's `SchemaOrg` through `seo.svelte`: the site and the
  software on `/`, an article and breadcrumbs per doc.

## Deploy

Cloudflare builds and deploys the site itself: the Cloudflare GitHub
app watches the repository, and every push to `main` runs a Workers
build. There is no workflow, token or wrangler file in the repository.
The settings live in the dashboard (Workers & Pages → svarness →
Settings → Build):

- Production branch: `main`
- Build command: `pnpm run site:build`
- Deploy command:
  `npx wrangler deploy --assets=apps/site/build --name=svarness --compatibility-date=2026-12-06`
  (`--assets` uploads the built folder as a static site)
- Node and pnpm: found from `engines` and `packageManager` in the root
  `package.json`

`svarness.com` is a custom domain on that Worker. CI
(`.github/workflows/ci.yml`) still runs the site's checks and tests on
every push.
