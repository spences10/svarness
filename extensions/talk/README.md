# Talk extension

[Setup, shortcuts and providers](../../docs/talk.md) ·
[Manifest](package.json)

The private package builds [commands.ts](src/commands.ts) into the
JavaScript entry in `svarness.extensions`. It uses `api.config_dir`
and `api.helpers.private_file` for the existing `talk.json`. The host
[redactor](../../packages/app/src/extensions/credentials.ts) masks
stored provider keys even if Talk is disabled or absent.

[Dictation](src/dictation.ts) uses the composer, meter, key, blur and
status APIs. It inserts text into the draft. It does not send a voice
note to the chat model. Disposal cancels the recording.

## Build and test outside the workspace

From the repository root with Node 26.4 or later and pnpm:

```sh
scratch=$(mktemp -d)
mkdir "$scratch/talk"
(
  cd extensions/talk
  cp -R package.json README.md src "$scratch/talk/"
  cd "$scratch/talk"
  pnpm install
  pnpm test
  pnpm run build
  pnpm pack --pack-destination "$scratch"
)
```

## Offline verification

To include terminal integration tests, run from the repository root:

```sh
pnpm exec vp test run extensions/talk apps/terminal/src/extensions/talk.test.ts apps/terminal/src/extensions/command-context.test.ts
```

The provider tests use local servers. The terminal tests put a fake
`pw-record` on an isolated `PATH` and replace `fetch`. They exercise
setup, Unicode insertion, cancellation and reloading during capture.

## Standalone command

Install the CLI and Talk tarballs in the parent of the source copy for
the public API check. Installation may need the network. Remove
shipped Talk from the test CLI so only one entry owns `/talk`.

```sh
pnpm run build
(cd apps/terminal && pnpm pack --pack-destination "$scratch")
cd "$scratch"
npm init -y
npm pkg set type=module
npm install ./svarness-*.tgz
(cd talk && pnpm run check:api)
cp -R node_modules/svarness/dist bare
mv bare/extensions/talk shipped-copy
XDG_CONFIG_HOME="$scratch/config" node bare/cli.js -e node_modules/@svarness/talk/dist/commands.mjs
```

Run `/talk status` to check registration without recording. The
offline demo does not load the package.
