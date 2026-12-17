# Agents

The [entry point](src/extension.ts) registers `/agents` and a
[provider](../../docs/custom-extensions.md#provide-agents). The
[team](src/team.ts) schedules turns, routes [mail](src/mailbox.ts) and
handles worktree and sandbox results. The
[peer inbox](src/peer-inbox.ts) keeps pending letters with their
original session.

## Standalone checks

Copy `package.json`, `README.md` and `src/` to a fresh directory. With
Node 26.4 or later and pnpm:

```sh
pnpm install
pnpm test
pnpm run build
pnpm pack
```

For `pnpm run check:api`, install a CLI with `register_agents` in the
parent directory. To try the packed entry, install both tarballs in a
scratch project with `type: module`. Remove the shipped copy from the
test CLI to avoid registering twice:

```sh
cp -R node_modules/svarness/dist bare
mv bare/extensions/agents shipped-copy
XDG_CONFIG_HOME="$PWD/config" node bare/cli.js -e node_modules/@svarness/agents/dist/extension.mjs
```

`/agents` opens the picker without making a model request. The
[host integration tests](../../packages/app/src/agent/) exercise child
conversations and delivery with offline models.
