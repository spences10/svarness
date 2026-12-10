---
title: MCP servers (mcp__ tools)
description:
  Connect to MCP servers from the terminal app; their tools are
  offered to the model as mcp__server__tool.
---

# MCP servers

The terminal app connects to the MCP servers in two config files and
offers their tools to the model. It is terminal only: the browser twin
has no screen for it. Tools are offered in a live session, not in the
offline demo.

## Config files

| File                             | Scope   |
| -------------------------------- | ------- |
| `~/.config/svarness/mcp.json`    | user    |
| `<workspace>/.svarness/mcp.json` | project |

The user path follows `XDG_CONFIG_HOME`, beside `auth.json`. Pi's
files under `~/.pi` are not read.

A project entry with the name of a user server that sets only
`enabled` and `timeout`, for example `{ "enabled": false }`, changes
those on the user's server; the rest of the user entry stays. Once the
folder is trusted such an entry may also set `exposure` and
`toolExposure`.

Any other project entry adds a server, or replaces the user's server
of that name, and needs project trust (see trust). Until the folder is
trusted such entries are skipped and listed in `/mcp`, and when
nothing has decided yet svarness asks once at start. `/trust` decides
later; the servers reload when the answer changes which load.

```json
{
	"mcpServers": {
		"files": {
			"command": "npx",
			"args": ["-y", "@modelcontextprotocol/server-filesystem", "."],
			"env": { "LOG": "${LOG_LEVEL}" },
			"cwd": "."
		},
		"docs": {
			"url": "https://example.com/mcp",
			"headers": { "Authorization": "Bearer ${DOCS_TOKEN}" }
		},
		"tracker": {
			"url": "https://tracker.example.com/mcp",
			"oauth": { "scope": "read" }
		},
		"github": {
			"url": "https://api.githubcopilot.com/mcp/",
			"description": "GitHub issues, pull requests and code.",
			"exposure": "codemode",
			"toolExposure": {
				"search_code": "direct",
				"delete_*": "hidden"
			}
		},
		"off": { "command": "srv", "enabled": false }
	}
}
```

- stdio server: `command`, `args`, `env`, `cwd` (relative to the
  workspace; default the workspace).
- Streamable HTTP server: `url`, `headers` (static), `oauth` (see
  [Sign-in](#sign-in)).
- `enabled: false` lists the server in `/mcp` and does not connect it.
- `timeout` is the per-request timeout in seconds.
- `description`: what the server offers, in a sentence. It is the
  server's line in the system prompt (see [Exposure](#exposure)).
- `exposure` and `toolExposure`: how the model reaches the tools (see
  [Exposure](#exposure)).
- `${VAR}` in `env` and `headers` values and in `oauth.clientSecret`
  is replaced from the environment. A name that is not set makes the
  entry invalid.
- An invalid file or entry is skipped, listed in `/mcp`, and does not
  stop the other servers.

Entries are checked by `validateMcpServerConfig` from
`@earendil-works/pi-mcp`. A stdio server runs the configured command
with your user's rights when the app starts; the guardrails and
sandbox do not apply to it.

## Tools

Servers connect in the background when the session starts, so their
tools appear once connected. Each tool is named
`mcp__<server>__<tool>` (at most 64 characters, made by
`createMcpToolName`) and takes the arguments of its MCP input schema.
Text results go back to the model as text; an image goes back as an
image (`ExtraToolResult.images`). A tool error from the server is
returned as an error result.

## Exposure

A server's `exposure` decides how the model reaches its tools;
`toolExposure` sets it for single tools. Its keys are tool names as
the server lists them, or patterns where `*` matches any characters.
An exact name wins over patterns; among patterns the first match wins.
Same values and rules as Pi's `mcp.json`.

| Exposure   | The model                                                                   |
| ---------- | --------------------------------------------------------------------------- |
| `direct`   | is declared the tool and can call it, also from codemode. Default.          |
| `codemode` | is not declared the tool; codemode scripts call it as `tools.<name>(args)`. |
| `deferred` | as `codemode`; svarness has no `tool_search` to load it for direct calls.   |
| `hidden`   | cannot reach the tool.                                                      |

`codemode-deferred` is read as `codemode`. A connected server is
listed in the system prompt by its namespace (`mcp__<server>`) and one
line: the first line of `description`, else of the instructions the
server sent when it connected, cut at 250 characters. For a server
with `codemode` or `deferred` tools the list says how to call them
from codemode. A server with both kinds of tool is listed only there.
A server whose tools are all `direct` is listed under "These tool
groups are declared to you; what each is for", only when it has such a
line, so the model learns what the server is for without its tools'
descriptions being repeated. The line appears once the server is
connected, so the system prompt changes then.

The default is `direct`; Pi's is `codemode`
([packages/mcp/src/exposure.ts](../packages/mcp/src/exposure.ts)).

## Codemode

The model's `codemode` tool can call every tool with `direct`,
`codemode` or `deferred` exposure as
`await tools.mcp__<server>__<tool>({...})`. The call resolves to the
result text, with one `[image <type>: not passed to scripts]` line per
image, and secrets masked before the script sees it while Mask secrets
is on. A tool error rejects with that text. `ALL_TOOLS` lists every
tool the script can call and `await describeTool(name)` returns a
tool's description and TypeScript declaration. The call limit and
deadline are in [commands](commands.md#codemode); time spent waiting
on a tool does not count toward the deadline. Code:
[packages/local/src/codemode.ts](../packages/local/src/codemode.ts).

## Resources

When a connected server offers resources, three tools are added for
all such servers. Each takes the server name:

- `list_mcp_resources` lists resources as JSON. With `server` it lists
  one page and `cursor` continues from `nextCursor`; without `server`
  it lists every resource of every server.
- `list_mcp_resource_templates` lists the URI templates of resources a
  server does not list directly, the same way.
- `read_mcp_resource` reads a resource by `server` and `uri`. Text
  goes back as text; an image or other binary content becomes a
  placeholder line.

Resources for MCP Apps (`ui://` URIs or `text/html;profile=mcp-app`)
are left out. A server with `hidden` exposure offers no resources. The
three tools are declared when one of the servers with resources has
`direct` exposure, and are reached from codemode only otherwise.
Listing and reading are retried once after an HTTP 408, 429 or 5xx;
tool calls are not.

## Review

In ask mode ([edit-modes](edit-modes.md)) each MCP tool call waits for
review in the review panel, like a shell command: Enter runs it, A
runs it and switches to auto, Esc declines. The panel shows the tool
name, the arguments and why it is reviewed. Auto mode runs calls at
once. Agents follow the session's mode, as they do for commands
([agents](agents.md)). A call a codemode script makes is reviewed the
same way; a declined call rejects in the script.

A tool whose server sets the `readOnlyHint` annotation to `true` runs
without review in ask mode, as the file read tools do. The hint is the
server's own claim, which the server you configured can get wrong.
Tools with the hint absent or `false` are reviewed. The
`destructiveHint` annotation is not read. The rule is the `review`
function of the tool in
[packages/mcp/src/tools.ts](../packages/mcp/src/tools.ts); the flow is
[packages/core/src/tool-review.ts](../packages/core/src/tool-review.ts).

The Tool call review setting (F2 Approvals) set to Run without asking
runs these calls without review in ask mode too; edits and shell
commands still follow their own settings.

The resource tools only read and are not reviewed.

## Sign-in

A remote server that answers 401 is shown as `needs sign-in` in
`/mcp`, and its tools are not offered until you sign in with
`/mcp login <server>`. Sign-in uses the OAuth client of
`@earendil-works/pi-mcp/oauth`: it finds the authorization server from
the MCP server, registers a client when none is configured, opens the
sign-in page in your browser and waits for the redirect on a loopback
address (`http://127.0.0.1:<port>/callback`). When the browser runs on
another machine, as over SSH, paste the address the browser ended on
into the panel instead. Esc cancels.

Tokens are stored in `mcp-auth.json` beside `auth.json`, one entry per
server name and URL, so a trusted project server that reuses a user
server's name keeps its own sign-in. The file follows the same rules
(directory 0700, file 0600, owned by you, not a symlink;
[packages/mcp/src/oauth-store.ts](../packages/mcp/src/oauth-store.ts)).
They are refreshed when they expire; a refresh takes the lock file
`mcp-auth.json.lock` so two svarness processes do not refresh at once.
Tool output is masked for them ([guardrails](guardrails.md)).

A server whose `headers` set `Authorization` does not use OAuth; an
entry with both `Authorization` and `oauth` is invalid. The `oauth`
fields are optional and passed to pi-mcp as they are:

| Field                   | Use                                                       |
| ----------------------- | --------------------------------------------------------- |
| `clientId`              | A client registered ahead; otherwise one is registered.   |
| `clientSecret`          | Its secret. `${VAR}` is replaced from the environment.    |
| `callbackPort`          | Fixed loopback port, for a client registered with it.     |
| `callbackUrl`           | Loopback redirect URI registered for `clientId`.          |
| `scope`                 | Scopes to ask for, space-separated.                       |
| `clientName`            | `client_name` for registration (default `svarness`).      |
| `clientRegistration`    | `auto` or `dcr`. `cimd` is refused: svarness has no CIMD. |
| `authServerMetadataUrl` | Authorization server metadata to use instead of discovery |

## /mcp

`/mcp` lists each server with its source, exposure, state
(`connecting`, `connected`, `failed` with the error, `disabled`,
`needs sign-in`) and the number of tools that are not hidden, then the
entries that were skipped.

| Command                   | Does                                                     |
| ------------------------- | -------------------------------------------------------- |
| `/mcp reconnect <server>` | Closes the connection and connects again.                |
| `/mcp enable <server>`    | Connects a disabled server and saves it as on.           |
| `/mcp disable <server>`   | Closes it, takes its tools away and saves it as off.     |
| `/mcp login <server>`     | Opens the sign-in panel, then connects.                  |
| `/mcp logout <server>`    | Removes the stored tokens; an enabled server reconnects. |

Enable and disable save the choice, as Pi's `/mcp` does: `enabled` is
set in the `mcp.json` that decides the server (the project file when
it has an entry for it, otherwise the user file). On is the default,
so a full entry loses the key; an override keeps it. Other content is
kept and the file keeps its indentation. The MCP servers row in
settings (F2) does the same: it lists each server with its state and
tool count, and Enter or Left / Right turns it on or off.

## Not supported yet

`tool_search` (so `deferred` tools are only reached from codemode),
`searchTools()` and `describeNamespace()` in scripts, the full
`CallToolResult` in scripts, and prompts. Signing out does not revoke
the tokens at the authorization server.

## Code

- Config, connections, sign-in and tools:
  [packages/mcp/src](../packages/mcp/src/index.ts).
- The extension:
  [apps/terminal/src/extensions/mcp](../apps/terminal/src/extensions/mcp/index.ts).
