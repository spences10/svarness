# Language servers

[Tools and server setup](../../docs/lsp.md) · [Manifest](package.json)

The terminal discovers the `lsp` switch in `svarness.bundled`. It
loads [src/extension.ts](src/extension.ts) in the checkout and the
JavaScript entry in `svarness.extensions` in a build. `vp pack`
bundles Valibot. The package is private. It needs no npm install at
startup.

The [entry](src/extension.ts) uses `register_tools`, `files_changed`
and `on_dispose`. The [report](src/report.ts) supplies counts, details
and warnings to `api.helpers.diagnostics_report`. Use a CLI with this
helper in its public `svarness` declarations. The host owns the saved
transcript format. No server or diagnostics rules run in the loader.

## Build and test outside the workspace

From the repository root on a POSIX host with Node 26.4 or later:

```sh
scratch=$(mktemp -d)
mkdir "$scratch/lsp"
(
  cd extensions/lsp
  cp -R package.json README.md src test "$scratch/lsp/"
  cd "$scratch/lsp"
  pnpm install
  pnpm test
  pnpm run build
  pnpm pack --pack-destination "$scratch"
)
```

## Check the tarballs

Only the API type check and CLI test need a compatible `svarness`
package. Install both tarballs in the parent of the source copy:

```sh
pnpm run build
(cd apps/terminal && pnpm pack --pack-destination "$scratch")
(cd "$scratch" && npm init -y && npm install ./svarness-*.tgz)
(cd "$scratch/lsp" && pnpm run check:api && node test/cli.ts ..)
```

Installation can need the network. The [test](test/cli.ts) runs
offline with a [scripted provider](test/provider.ts) and the
[fake server](src/fake-server.ts). It checks the shipped entry, the
saved off switch, a CLI copy without the package and the standalone
entry loaded with `-e`. The CLI copy avoids installing two owners of
the same tools. Replacement precedence is tracked in
[#617](https://github.com/spences10/svarness/issues/617).
