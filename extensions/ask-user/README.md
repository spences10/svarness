# Questions from the model

[Tool and controls](../../docs/ask-user.md) · [Manifest](package.json)

The private package builds [the tool](src/extension.ts) to the
JavaScript entry in `svarness.extensions`. It needs a CLI with
`api.interactive` and `api.helpers.form`. The host owns
[form validation](../../packages/ask-user/src/form.ts), review labels,
the panel and trust prompts. The tool requires options for each
question and at least two questions in a group.

The shipped `ask-user` switch reads the saved `ask_user` preference on
each turn. Installed packages still require `/reload` for switch
changes ([#617](https://github.com/spences10/svarness/issues/617)).

## Try the standalone package

From the repository root, build both tarballs and install them in a
scratch directory. Installation may need the network.

```sh
pnpm run build
scratch=$(mktemp -d)
(cd apps/terminal && pnpm pack --pack-destination "$scratch")
(cd extensions/ask-user && pnpm pack --pack-destination "$scratch")
cp extensions/ask-user/test/provider.ts "$scratch/provider.ts"
cd "$scratch"
npm init -y
npm pkg set type=module
npm install ./svarness-*.tgz
cp -R node_modules/svarness/dist bare
mv bare/extensions/ask-user shipped-copy
```

The [scripted provider](test/provider.ts) replaces `fetch` only in
these test processes. The first run expects one `ask_user` tool. Press
Enter on `core` and check for `The user chose: core.` The second run
expects `No model question tool.`

```sh
(
  export HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/config"
  export NODE_OPTIONS="--import=$scratch/provider.ts" DEEPSEEK_API_KEY=offline
  entry=node_modules/@svarness/ask-user-tool/dist/extension.mjs
  EXPECT_ASK=on node bare/cli.js --model deepseek/deepseek-flash -e "$entry" check
  EXPECT_ASK=off node bare/cli.js --model deepseek/deepseek-flash -e "$entry" --print check
)
```
