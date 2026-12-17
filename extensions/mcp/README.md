# MCP extension

[Registration](src/registration.ts) reads `mcp.json` in the active
svarness configuration directory and `.svarness/mcp.json` in the
workspace. Project servers follow `api.trusted()` and the
`project_trust` event. [Server controls](src/servers.ts) publish live
status in F2. `/mcp` lists servers and available commands.

[OAuth](src/oauth-store.ts) keeps sign-ins in `mcp-auth.json` by
server name and URL. The host must provide `api.helpers.private_file`,
`api.open_url` and `api.register_settings_group`.

## Build and test outside the workspace

From this directory, with Node 26.4 or newer and pnpm:

```sh
pnpm install
pnpm test
pnpm run build
pnpm pack
```

The [manifest](package.json) declares the build and test runner. The
tests use local stdio processes and a loopback OAuth server.
`pnpm pack` builds the JavaScript entry. No CLI install is required
for these steps. For `pnpm run check:api`, install a compatible
`svarness` package alongside this directory or in its parent so that
TypeScript can read the public declarations.

## Load the standalone entry

Use a scratch project with the CLI and extension tarballs installed.
If the CLI already ships MCP, move its copy out of the scratch build
so that only one package registers `/mcp`.

```sh
cp -R node_modules/svarness/dist bare
mv bare/extensions/mcp shipped-copy
mkdir -p config/svarness
printf '%s\n' '{"mcpServers":{"example":{"command":"unused","enabled":false}}}' > config/svarness/mcp.json
XDG_CONFIG_HOME="$PWD/config" node bare/cli.js -e node_modules/@svarness/mcp/dist/registration.mjs
```

Use `type: module` in the scratch project's `package.json`. `/mcp`
lists `example` as disabled. F2 → Sandboxes and servers → MCP servers
shows `Off`. No connection is started for the disabled entry.
