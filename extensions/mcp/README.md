# @svarness/mcp

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/mcp?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/mcp)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Connect svarness to Model Context Protocol (MCP) servers. The model
can use their tools, and you can manage connections from the terminal.

## Install

```sh
svarness install npm:@svarness/mcp
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Server configuration

[Registration](https://github.com/spences10/svarness/blob/main/extensions/mcp/src/registration.ts) reads `mcp.json` in the active
svarness configuration directory and `.svarness/mcp.json` in the
workspace. Project servers follow `api.trusted()` and the
`project_trust` event. [Server controls](https://github.com/spences10/svarness/blob/main/extensions/mcp/src/servers.ts) publish live
status in F2. `/mcp` lists servers and available commands.

[Direct server calls](https://github.com/spences10/svarness/blob/main/extensions/mcp/src/session.ts)
have expandable results. Their labels omit the `mcp__` prefix; the
model still uses the full tool name.

[OAuth](https://github.com/spences10/svarness/blob/main/extensions/mcp/src/oauth-store.ts) keeps sign-ins in `mcp-auth.json` by
server name and URL. On hosts that support private file redaction,
[registration](https://github.com/spences10/svarness/blob/main/extensions/mcp/src/registration.ts) declares which fields to mask in logs, even after
MCP is disabled or removed. No sign-in data is copied. Logout waits
for an active token refresh before deleting the sign-in.

The host must provide `api.helpers.private_file`, `api.open_url` and
`api.register_settings_group`.

The tests use local stdio processes and a loopback OAuth server.
Run `/mcp` with an empty configuration to check registration without
connecting a server. See [MCP](https://github.com/spences10/svarness/blob/main/docs/mcp.md) for configuration.

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
