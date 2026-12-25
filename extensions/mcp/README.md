# @svarness/mcp

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/mcp?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/mcp)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/svarness/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/svarness/svarness/main/assets/readme-hero.png)](https://svarness.com)

Connect svarness to Model Context Protocol (MCP) servers. The model
can use their tools, and you can manage connections from the terminal.

## Install

```sh
svarness install npm:@svarness/mcp
```

In an open session, run `/reload`, then `/extensions` to check the
installation.

## Use the client without Svarness

Install `@svarness/mcp` in a Node project and import the client entry
point. It does not load the extension or require the Svarness CLI.

```js
import { McpConnection, StdioTransport } from '@svarness/mcp/client';

const client = new McpConnection({
	name: 'example',
	version: '1.0.0',
	transport: () =>
		new StdioTransport({
			command: process.execPath,
			args: ['server.mjs'],
			cwd: process.cwd(),
			env: {},
		}),
});

try {
	const { tools } = await client.start();
	console.log(tools.map((tool) => tool.name));
} finally {
	await client.close();
}
```

`call_tool(name, args, { signal })` returns the MCP result, including
structured data and images. For HTTP, use `StreamableHttpTransport`
with `url`, `headers` and optionally a custom `fetch` for
authentication.

## Server configuration

[Registration](https://github.com/svarness/svarness/blob/main/extensions/mcp/src/registration.ts)
reads `mcp.json` in the active svarness configuration directory and
`.svarness/mcp.json` in the workspace. Project servers follow
`api.trusted()` and the `project_trust` event.
[Server controls](https://github.com/svarness/svarness/blob/main/extensions/mcp/src/servers.ts)
publish live status in F2. `/mcp` lists servers and available
commands.

Set `"lazy": true` on a server to reuse its tool catalog across
sessions and connect on first use. `/mcp reconnect <server>` refreshes
it.

[Direct server calls](https://github.com/svarness/svarness/blob/main/extensions/mcp/src/session.ts)
have expandable results. Their labels omit the `mcp__` prefix; the
model still uses the full tool name.

[OAuth](https://github.com/svarness/svarness/blob/main/extensions/mcp/src/oauth/store.ts)
keeps sign-ins in `mcp-auth.json` by server name and URL. On hosts
that support private file redaction,
[registration](https://github.com/svarness/svarness/blob/main/extensions/mcp/src/registration.ts)
declares which fields to mask in logs, even after MCP is disabled or
removed. No sign-in data is copied. Logout waits for an active token
refresh before deleting the sign-in.

The host must provide `api.helpers.private_file`, `api.open_url` and
`api.register_settings_group`.

The tests use local stdio processes and a loopback OAuth server. Run
`/mcp` with an empty configuration to check registration without
connecting a server. See
[MCP](https://github.com/svarness/svarness/blob/main/docs/mcp.md) for
configuration.

[Build and test with the packed CLI](https://github.com/svarness/svarness/blob/main/extensions/README.md)
