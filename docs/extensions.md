---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

The core is what the app always has, in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte) and
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts):
sessions, the model, settings, edit modes and the composer. An
extension plugs into the core through one contract.

An extension is a folder under `apps/terminal/src/extensions/` with an
`index.ts` that exports one `Extension`. The list of extensions is
[apps/terminal/src/extensions/index.ts](../apps/terminal/src/extensions/index.ts).
Adding an extension means adding its folder and one line to that list.

/talk is the first extension:
[apps/terminal/src/extensions/talk/](../apps/terminal/src/extensions/talk/index.ts).

## What an extension declares

The type is in
[apps/terminal/src/extensions/extension.ts](../apps/terminal/src/extensions/extension.ts).

| Part       | What it does                                                              |
| ---------- | ------------------------------------------------------------------------- |
| `commands` | Slash commands. They show in the picker, `/help` and the system prompt.   |
| `start`    | Runs once in a live session, given `auth_path`. Not called in the demo.   |
| `mount`    | Runs once while the app starts. Returns the parts below.                  |
| `run`      | Handles the extension's commands: a message, a panel to open, or nothing. |
| `panel`    | Makes a panel by id, with `extension_panel(component, props)`.            |
| `key`      | Sees keys while the composer has them; returns true when it used one.     |
| `title`    | The composer's title while the extension is busy.                         |
| `dispose`  | Runs when the app closes.                                                 |

## Boundaries

Files outside an extension folder reach it only through
`extensions/index.ts`, and extensions do not import each other.
`bun run check` reports any other import
([tools/checks/extensions.ts](../tools/checks/extensions.ts)).

## Not covered yet

Extensions have no settings or browser-twin parts, and there is no way
to load an extension from outside the repository.
