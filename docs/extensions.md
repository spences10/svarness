---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

Bundled extensions and files you load use the same
[ExtensionApi](../packages/domain/src/extension-api.ts) and
[registry](../apps/terminal/src/extensions/user/registry.ts). The
[build](../apps/terminal/build.ts) publishes the types with
`svarness`. See [Custom extensions](custom-extensions.md) for the API
and [Extension examples](extension-examples.md) for copyable tool
rules.

## Startup and reload

The [terminal](../apps/terminal/src/extensions/index.ts) checks the
[F2 switches](settings.md#extensions), creates shared services and
registers each enabled bundle. Packages with a `svarness.bundled`
entry in the harness's own `extensions/` directory supply their switch
ID, label, hint and source entry. The
[build](../apps/terminal/build.ts) copies each manifest and its
`svarness.extensions` JavaScript entries to `dist/extensions/`. For
shipped packages with `live_tools: true`, the registry checks the
switch when reading tools instead of skipping setup. The offline demo
loads only shipped packages with `offline: true` and
[waits for setup](../apps/terminal/src/open-app.ts) before mounting.
Neither flag changes how installed packages load. The
[file loader](../apps/terminal/src/extensions/user/index.ts) checks
switches by absolute path for loose files and by scope, package name
and relative path for
[npm entries](custom-extensions.md#install-an-npm-extension). Only
trusted projects supply extensions automatically.

[FileRegistrations](../packages/app/src/extensions/registrations.ts)
collects each file's contributions. The terminal registry publishes
those contributions together when setup succeeds. `UserSlot.info()`
passes
[registered skill directories](custom-extensions.md#ship-skills-with-an-extension)
to [skill discovery](../packages/model/src/agent-context.ts).
`session_commands` combines core commands with the registered
commands. The
[bundled names](../packages/app/src/extensions/commands.ts) stay
reserved even when disabled.

Once the terminal is attached and initial setup finishes, the registry
calls `ready` handlers. Later files get `ready` after their own setup.
`/reload` disposes the registry and reopens the session with the saved
switches.

## Bundled extensions

- [Agents](../apps/terminal/src/extensions/agents/index.ts): `/agents`
  opens the agent picker or a named conversation. A
  `register_tool_source` callback supplies team and peer tools.
- [Questions from the model](../extensions/ask-user/src/extension.ts):
  `ask_user` is offered only in interactive sessions and uses
  `api.ui(signal).form`. Turning the tool off leaves the
  [question panel](../apps/terminal/src/extensions/ask-user/index.ts)
  available for trust and other prompts.
- [Collaboration](../extensions/collaboration/src/index.ts):
  [rooms](agents.md#rooms) share membership and history through
  SQLite. Invitations and the [@ picker](mentions.md) use the same
  [participant directory](../extensions/collaboration/src/participants.ts).
- [Language servers](../extensions/lsp/src/extension.ts): the client
  supplies tools and diagnostics on `files_changed`. `on_dispose`
  stops it.
- [MCP](../extensions/mcp/src/registration.ts): alongside `/mcp`, the
  extension handles project trust changes and calls `register_tools`
  as servers connect or disconnect. Its
  [live settings group](custom-extensions.md#live-settings-groups)
  publishes server status and saves toggles.
- [Sandboxes](../extensions/sandbox/src/registration.ts): `/sandbox`
  manages providers. The `ready` handler starts image probes and
  checks for sandboxes to recover.
- [Talk](../extensions/talk/src/commands.ts): dictation starts on a
  held Space or via `after_command` for `/talk`. `blur` and
  `on_dispose` cancel it. The package registers the command at load
  time.
- [Workflows](../packages/app/src/extensions/workflow.ts) registers
  [`/eval`](../packages/app/src/commands/eval-command.ts) and the two
  live tools. The command reads
  [advice](../packages/app/src/commands/eval-advice.ts), lists masked
  turn previews and
  [saves cases](../packages/app/src/commands/eval-capture.ts). The
  [replay tool](../packages/eval/src/workflow.ts) handles
  verification, previews and paid runs.

## Terminal integration

The [live session](../apps/terminal/src/live-model.ts) connects the
team, settings, conversation and evaluation services.
[UserSlot](../apps/terminal/src/extensions/user/index.ts) builds each
handler's context, including
[session access](../packages/app/src/extensions/session.ts) for
commands.

Extensions describe prompts and use
[composer methods](../apps/terminal/src/extensions/composer.ts). The
terminal
[creates panels](../apps/terminal/src/extensions/extension.ts),
[queues them](../apps/terminal/src/extensions/panel-queue.svelte.ts)
and owns the renderer.

The [tool runner](../packages/model/src/tools/extra.ts) passes the
model's arguments to `run` without checking the tool's schema. It
sends up to 32,000 characters of result text. For tools that return
images, it skips any image over 7 million base64 characters and adds a
note to the result.

The [import check](../tools/checks/extensions.ts) keeps terminal
extension folders separate. The shared files beside them, including
`apps/terminal/src/extensions/index.ts`, can import their contents.
