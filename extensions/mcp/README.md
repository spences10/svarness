# MCP extension

[Registration](src/registration.ts) reads `mcp.json` in the active
svarness configuration directory and `.svarness/mcp.json` in the
workspace. Project servers follow `api.trusted()` and the
`project_trust` event. [Server controls](src/servers.ts) publish live
status in F2. `/mcp` lists servers and available commands.

[OAuth](src/oauth-store.ts) keeps sign-ins in `mcp-auth.json` by
server name and URL. The host must provide `api.helpers.private_file`,
`api.open_url` and `api.register_settings_group`.

The tests use local stdio processes and a loopback OAuth server.
Run `/mcp` with an empty configuration to check registration without
connecting a server. See [MCP](../../docs/mcp.md) for configuration.

[Build and test with the packed CLI](../README.md)
