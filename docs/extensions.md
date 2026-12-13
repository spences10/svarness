---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

The core is what the app always has, in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte) and
[packages/app/src/commands/commands.ts](../packages/app/src/commands/commands.ts):
sessions, the model, settings and the composer. An extension plugs
into the core through one contract.

An extension is a folder under `apps/terminal/src/extensions/` with an
`index.ts` that exports one `Extension`. The list of extensions is
[apps/terminal/src/extensions/index.ts](../apps/terminal/src/extensions/index.ts).
Adding an extension means adding its folder and one line to that list.

/talk, ask_user, the language-server tools, the MCP servers and the
agent tools are extensions:
[apps/terminal/src/extensions/talk/](../apps/terminal/src/extensions/talk/index.ts),
[apps/terminal/src/extensions/ask-user/](../apps/terminal/src/extensions/ask-user/index.ts),
[apps/terminal/src/extensions/lsp/](../apps/terminal/src/extensions/lsp/index.ts),
[apps/terminal/src/extensions/mcp/](../apps/terminal/src/extensions/mcp/index.ts),
[apps/terminal/src/extensions/agents/](../apps/terminal/src/extensions/agents/index.ts).

## What an extension declares

The type is in
[apps/terminal/src/extensions/extension.ts](../apps/terminal/src/extensions/extension.ts).

| Part       | What it does                                                                      |
| ---------- | --------------------------------------------------------------------------------- |
| `commands` | Slash commands. They show in the picker, `/help` and the system prompt.           |
| `start`    | Runs once in a live session, given `auth_path` and `cwd`. Not called in the demo. |
| `tools`    | Tools the model may call, read at the start of each turn.                         |
| `report`   | After a turn that applied changes: markdown for the reply about them.             |
| `web`      | Its part in the browser twin, or `{ terminal_only: reason }`. Required.           |
| `mount`    | Runs once while the app starts. Returns the parts below.                          |
| `run`      | Handles the extension's commands: a message, a panel to open, or nothing.         |
| `panel`    | Makes a panel by id, with `extension_panel(component, props)`.                    |
| `key`      | Sees keys while the composer has them; returns true when it used one.             |
| `title`    | The composer's title while the extension is busy.                                 |
| `dispose`  | Runs when the app closes.                                                         |

## Tools for the model

`tools(state)` returns `ExtraTool`s
([packages/core/src/contracts.ts](../packages/core/src/contracts.ts)):
a `name`, a `description`, a JSON Schema object for `parameters`, and
`run(args, signal)`. `args` is what the model sent, unchecked, so
`run` parses it. `run` resolves to
`{ text, images?, is_error?, shown? }`: `text` goes back to the model
(cut at 32,000 characters, never stored in the context sidecar),
`images` (`{ data, mime }`, base64 data) go back after it as images,
and `shown` is markdown the reply shows the user after the call.
`signal` aborts when the turn is stopped. An image over 7 million
base64 characters is left out with a note in `text`. A model that
takes no images gets a placeholder in its place, as Pi does for any
tool image. `state` is what `start` returned, and undefined in the
offline demo, where an extension offers no tools.

[apps/terminal/src/extensions/index.ts](../apps/terminal/src/extensions/index.ts)
collects them (startup fails if two extensions share a tool name),
[apps/terminal/src/main.ts](../apps/terminal/src/main.ts) passes them
to the conversation, and
[packages/model/src/tools/extra.ts](../packages/model/src/tools/extra.ts)
offers them with the built-in tools. A tool that needs the user opens
a panel with the host's `open_panel(panel)`. If another panel is open
the new one waits until it closes; `waiting()` says whether it still
does, and `close()` takes it away again.

## After a turn that changed files

`report(state)` returns a function that gets the paths of the files a
turn changed and an abort signal, and resolves to markdown or
undefined.
[packages/core/src/turn-checks.ts](../packages/core/src/turn-checks.ts)
runs it at the end of the turn and adds the text to the reply, which
shows on both screens and goes to the model with the reply. A throw is
shown as a line in the reply. `state` is what `start` returned;
`LiveContext` also gives `cwd`, the workspace folder.

## In the browser twin

An extension's `web.part` returns a `WebExtension`
([apps/web/src/routes/extension.ts](../apps/web/src/routes/extension.ts)):
`GET /ext/<id>/state` and a WebSocket at `/ext/<id>/socket`, behind
the same token as the rest of the page; a socket also needs the page's
Origin. The page's half is a folder under
[apps/web/src/client/extensions/](../apps/web/src/client/extensions/index.ts)
with the same id, listed there, which the composer mounts: keys, a
title above the composer, a button beside it, and a form above it
(`client_form`).

## Your own extensions

See [Custom extensions](custom-extensions.md) for extension files,
confirmations, tool handlers and the public API. The folder contract
above is for extensions built into the terminal app.

### Register a theme

[Add a theme to both screens](custom-extensions.md#register-a-theme).

### Ask the agent to change one

[Change an extension and check that it loads](custom-extensions.md#change-or-troubleshoot-an-extension).

## Boundaries

Files outside an extension folder reach it only through its
`extensions/index.ts`, and extensions do not import each other. This
holds for both `apps/terminal/src/extensions/` and
`apps/web/src/client/extensions/`. `pnpm run check` reports any other
import ([tools/checks/extensions.ts](../tools/checks/extensions.ts)).

## Parity with the browser twin

[apps/terminal/src/commands/parity.test.ts](../apps/terminal/src/commands/parity.test.ts)
fails when:

- an extension with a `web.part` has no page half with the same id
  (the `id:` in its `index.ts`) in `apps/web/src/client/extensions/`,
  or a page half has no terminal extension;
- a core command in `core_commands`
  ([packages/app/src/commands/commands.ts](../packages/app/src/commands/commands.ts))
  has no `web` field. It is a web action name from
  [apps/web/src/wire/index.ts](../apps/web/src/wire/index.ts)
  (`action_names`), a page route (`{ route }`), or
  `{ terminal_only: reason }`.

The test lives in the terminal app because the apps cannot import each
other and the terminal app is the one that can load both lists. Keys
are not checked.

## Not covered yet

Extensions have no settings of their own in F2; the Sandbox and MCP
servers panels are built into the settings panel
([apps/terminal/src/settings/panel.svelte](../apps/terminal/src/settings/panel.svelte)).
Your own extensions (above) cannot add slash commands or panels.
