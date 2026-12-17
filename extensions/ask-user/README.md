# Questions from the model

The [entry](src/extension.ts) registers `ask_user` in interactive
sessions. It uses `api.helpers.form` for validation and review labels
and `api.ui(signal).form` for the [question panel](../../docs/ask-user.md).

## Offline check

After building, use the [scripted provider](test/provider.ts) from this
folder. The first run offers one question. Choose `core` and check for
`The user chose: core.` Quit before the print run, which expects
`No model question tool.`

```sh
(
  scratch=$(mktemp -d)
  export HOME="$scratch" XDG_CONFIG_HOME="$scratch/config"
  export SVARNESS_DB_PATH="$scratch/state.db" DEEPSEEK_API_KEY=offline
  export NODE_OPTIONS="--import=$PWD/test/provider.ts"
  cli="$PWD/node_modules/.bin/svarness"
  entry="$PWD/dist/extension.mjs"
  cd "$scratch"
  EXPECT_ASK=on "$cli" --model deepseek/deepseek-flash -e "$entry" check
  EXPECT_ASK=off "$cli" --model deepseek/deepseek-flash -e "$entry" --print check
)
```

[Build and test with the packed CLI](../README.md)
