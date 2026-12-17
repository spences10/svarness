# Workflows

The [provider](src/extension.ts) registers through
[`api.register_workflows`](../../docs/custom-extensions.md#provide-workflows).
It handles `/eval` help, turn previews and recommendations. The
[advice tool](src/advice.ts) reads existing results without running
trials. The host handles `/eval save` and replay execution.

## Check outside the workspace

Copy `package.json`, `README.md` and `src/` into a fresh directory.
With Node 26.4 or later and pnpm, run:

```sh
pnpm install
pnpm test
pnpm run build
pnpm pack
```

For `pnpm run check:api`, install a CLI with `register_workflows` in
the parent directory. The [manifest](package.json) points to the
compiled entry. The shipped switch ID is `workflow`; `offline: true`
loads `/eval` in the demo without offering model tools.

## Check with the packed CLI

Install the CLI and extension tarballs together in a scratch project
with `type: module`. Move the shipped copy out of the test CLI so only
one provider registers:

```sh
cp -R node_modules/svarness/dist bare
mv bare/extensions/workflow shipped-copy
XDG_CONFIG_HOME="$PWD/config" node bare/cli.js -e node_modules/@svarness/workflows/dist/extension.mjs
```

Run `/eval help` to check registration without a model call. The same
CLI without `-e` should report an unknown command.
