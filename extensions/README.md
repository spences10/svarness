# Independent extensions

Each folder is an independent `@svarness` package. Its `package.json`
lists the built entry under `svarness.extensions`. The CLI does not
install these packages by default. Use `-e` or
[load an extension automatically](../docs/installing-extensions.md#load-an-extension-automatically).

## Check all packages

From the repository root with Node 26.4 or later, pnpm and npm:

```sh
packed=$(mktemp -d)
pnpm run build
(cd apps/terminal && pnpm pack --pack-destination "$packed")
pnpm run check:boundaries
node tools/checks/extension/ci.ts extensions "$packed"
```

The [CI runner](../tools/checks/extension/ci.ts) installs each package
with the packed CLI in a temporary directory, then runs `check:api`,
`build` and `test`.

## Check types in the workspace

The language server and `check:api` use each package’s
`tsconfig.json`. To share the packed CLI across extensions, run from
the repository root:

```sh
pnpm install --frozen-lockfile
npm install --prefix extensions --no-save --package-lock=false "$packed"/svarness-*.tgz
pnpm --filter './extensions/*' run check:api
```

A package’s own `node_modules/svarness` takes precedence over
`extensions/node_modules/svarness`.

## Try one package

Use the CLI archive above. For example, from the repository root:

```sh
cd extensions/talk
npm install --no-save "$packed"/svarness-*.tgz
npm run check:api
npm run build
npm test
npm pack --dry-run
scratch=$(mktemp -d)
XDG_CONFIG_HOME="$scratch/config" SVARNESS_DB_PATH="$scratch/state.db" \
  ./node_modules/.bin/svarness --workspace "$scratch" -e "$PWD/dist/commands.mjs"
```

The temporary configuration keeps the test separate from installed
copies. Run `/extensions`, `/talk status`, then `/reload` and check
`/extensions` again. No recording or model request is needed.
