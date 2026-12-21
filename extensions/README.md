# Independent extensions

Each folder is an independent `@svarness` package. Its `package.json`
sets public npm access and lists the JavaScript entry under
`svarness.extensions`. The CLI does not install these packages by
default. The [loader](../docs/installing-extensions.md#load-an-extension-automatically) accepts the
built entry with `-e` or discovers a package folder in a personal or
trusted project extension directory.

## Check all packages

From the repository root with Node 26.4 or later, pnpm and npm:

```sh
packed=$(mktemp -d)
pnpm run build
(cd apps/terminal && pnpm pack --pack-destination "$packed")
pnpm run check:boundaries
node tools/checks/extension/ci.ts extensions "$packed"
```

The [CI runner](../tools/checks/extension/ci.ts) copies each package to
a temporary directory, installs its development dependencies and the
packed CLI, then runs `check:api`, `build` and `test` in that order.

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
