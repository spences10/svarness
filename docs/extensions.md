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
| `web`      | Its part in the browser twin, or `{ terminal_only: reason }`. Required.   |
| `mount`    | Runs once while the app starts. Returns the parts below.                  |
| `run`      | Handles the extension's commands: a message, a panel to open, or nothing. |
| `panel`    | Makes a panel by id, with `extension_panel(component, props)`.            |
| `key`      | Sees keys while the composer has them; returns true when it used one.     |
| `title`    | The composer's title while the extension is busy.                         |
| `dispose`  | Runs when the app closes.                                                 |

## In the browser twin

An extension's `web.part` returns a `WebExtension`
([apps/web/src/extension-routes.ts](../apps/web/src/extension-routes.ts)):
`GET /ext/<id>/state` and a WebSocket at `/ext/<id>/socket`, behind
the same token as the rest of the page; a socket also needs the page's
Origin. The page's half is a folder under
[apps/web/src/client/extensions/](../apps/web/src/client/extensions/index.ts)
with the same id, listed there, which the composer mounts: keys, a
title above the composer, and a button beside it.

## Boundaries

Files outside an extension folder reach it only through its
`extensions/index.ts`, and extensions do not import each other. This
holds for both `apps/terminal/src/extensions/` and
`apps/web/src/client/extensions/`. `bun run check` reports any other
import ([tools/checks/extensions.ts](../tools/checks/extensions.ts)).

## Not covered yet

Extensions have no settings in F2, and there is no way to load an
extension from outside the repository (#99).
