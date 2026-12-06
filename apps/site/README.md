# svarness.com

The landing page and the docs, built with SvelteKit and
`@sveltejs/adapter-static` into `apps/site/build/`, every page
prerendered. Private: not part of the published `svarness` package.

```sh
bun run --filter @svarness/site dev       # http://localhost:5250
bun run --filter @svarness/site build     # writes apps/site/build
bun run --filter @svarness/site preview   # serves the build on 5250
bun run --filter @svarness/site test
```

## Where the content comes from

- Docs: the repository's `docs/*.md`, compiled by mdsvex in place
  (`$repo/docs` in `vite.config.ts`; `src/lib/server/docs.ts`,
  `src/lib/docs/documents.ts`). A page without a `description` in its
  front matter is not published, the same rule as the `svarness_docs`
  tool (`list_docs` in `packages/model/src/docs-tool.ts`). The sidebar
  order is `src/lib/docs/groups.ts`; a published doc missing from it
  fails `src/lib/server/docs.test.ts`.
- Links in the docs: to another published doc become `/docs/<page>`;
  to any other file lead to `github.com/spences10/svarness/blob/main/`
  (`src/lib/docs/links.ts`).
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
  builds the reels first; run `bun run --filter @svarness/reels build`
  once before `dev`.
- Machine files: `/llms.txt`, `/llms-full.txt`, `/sitemap.xml`,
  `/robots.txt`, and each doc as markdown at `/docs/<page>.md`
  (`src/lib/server/machine-files.ts`). Every page links to `/llms.txt`
  in its head.
- Structured data: JSON-LD from `src/lib/structured-data.ts`, written
  by svead's `SchemaOrg` through `seo.svelte`: the site and the
  software on `/`, an article and breadcrumbs per doc.

## Deploy

`.github/workflows/site.yml` tests, builds and runs
`wrangler pages deploy apps/site/build --project-name=svarness` on a
push to `main` that changes `apps/site`, `apps/reels`, `apps/web`,
`docs`, `assets` or `packages`. It can also be run by hand from the
Actions tab.

One-time setup, by the repository owner:

1. Create the Pages project (Direct Upload), once, from a machine
   logged in to Cloudflare:

   ```sh
   bunx wrangler login
   bunx wrangler pages project create svarness --production-branch=main
   ```

2. Create an API token at Cloudflare dashboard → My Profile → API
   Tokens → Create Token, with the permission **Account → Cloudflare
   Pages → Edit**, scoped to the account.
3. Add two repository secrets (GitHub → Settings → Secrets and
   variables → Actions): `CLOUDFLARE_API_TOKEN` (the token) and
   `CLOUDFLARE_ACCOUNT_ID` (the account ID on the dashboard's overview
   page or in `bunx wrangler whoami`).
4. Run the workflow once (Actions → Site → Run workflow), then in the
   dashboard open Workers & Pages → svarness → Custom domains → Set up
   a custom domain, and add `svarness.com` (and `www.svarness.com` if
   wanted). With the domain's DNS on Cloudflare the records are added
   for you; otherwise add the CNAME it shows at your DNS host.

Cloudflare's docs:
[Direct Upload with CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/),
[custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/).
