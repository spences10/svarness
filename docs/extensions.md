---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

## Your own extensions

A file's default export and a bundled extension's `setup` receive the
same [ExtensionApi](../packages/domain/src/extension-api.ts). The
[build](../apps/terminal/build.ts) publishes those types with
`svarness`, including the
[sandbox types](../packages/domain/src/extension-sandbox.ts). See
[Custom extensions](custom-extensions.md) for examples.

The [language server extension](../extensions/lsp/src/extension.ts)
creates a client for `api.cwd`, registers its tools, handles
`files_changed` and stops the client with `on_dispose`. Neither a
terminal component nor a separate tool registry is needed.

## Bundled extensions

The [terminal list](../apps/terminal/src/extensions/index.ts) connects
bundled code to the app. The packages in [extensions/](../extensions/)
contain the implementations:

- [Agents](../extensions/agents/src/index.ts): team, mailbox and agent
  tools.
- [Language servers](../extensions/lsp/src/index.ts): client and
  diagnostics.
- [MCP](../extensions/mcp/src/commands.ts),
  [Sandboxes](../extensions/sandbox/src/commands.ts) and
  [Talk](../extensions/talk/src/commands.ts) each handle their own
  commands.

The [workflow integration](../packages/app/src/extensions/workflow.ts)
connects the session to eval tools and the
[`/eval` command](../packages/app/src/commands/eval-advice.ts). The
[question panel](../apps/terminal/src/extensions/ask-user/index.ts)
serves both `ask_user` and the app's own prompts.

## Startup and reload

`start_extensions` checks each [switch](settings.md#extensions) before
starting a live extension. A disabled extension has no session state,
commands or tools. Questions from the model controls just the tool, so
the shared panel stays mounted. The offline demo mounts extensions
without starting them.

The [file loader](../apps/terminal/src/extensions/user/index.ts)
checks each file's absolute path against the switches. Only trusted
projects supply files automatically. The
[registry](../apps/terminal/src/extensions/user/registry.ts) publishes
registrations together after setup succeeds. `session_commands` reads
the active extensions' commands, including files that finish loading
after the terminal mounts. `/reload` rebuilds the app and reopens the
session with the saved switches.

## Terminal integration

[UserSlot](../apps/terminal/src/extensions/user/index.ts) builds a
context for each handler. The
[composer](../apps/terminal/src/extensions/composer.ts) tracks focus
and key ownership.
[Session access](../packages/app/src/extensions/session.ts) is bound
to the live conversation.
[MCP](../apps/terminal/src/extensions/mcp/index.ts) uses the public
trust events, tool registration and cleanup, but its login panel still
uses the internal terminal API.

The internal [Extension](../apps/terminal/src/extensions/extension.ts)
type connects bundled code to the terminal:

- `start(live)` creates state. `extension_state` looks it up by the
  definition that created it. `mount(host, state)` connects that state
  to the running terminal.
- `host.open_panel` waits for another open panel to close. Extension
  files can request [forms](custom-extensions.md#forms), not mount
  components.
- `tools(state)` supplies
  [extra tools](../packages/domain/src/extra-tools.ts) at the start of
  each turn. `report(state)` supplies a
  [turn-end check](../packages/core/src/turn-checks.ts) for changes
  applied through file tools.

The [tool runner](../packages/model/src/tools/extra.ts) passes the
model's arguments to `run` without checking the tool's schema. It
sends up to 32,000 characters of result text. For tools that return
images, it skips any image over 7 million base64 characters and adds a
note to the result.

The [import check](../tools/checks/extensions.ts) keeps terminal
extension folders separate. The shared files beside them, including
`apps/terminal/src/extensions/index.ts`, can import their contents.
