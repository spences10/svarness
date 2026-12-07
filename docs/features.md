---
title: Features in the terminal app
tags: [features, extensions, contributing]
---

# Features in the terminal app

A feature is a folder under `apps/terminal/src/features/` with an
`index.ts` that exports one `Feature`. The list of features is
[apps/terminal/src/features/index.ts](../apps/terminal/src/features/index.ts).
Adding a feature means adding its folder and one line to that list.

/talk is the first feature:
[apps/terminal/src/features/talk/](../apps/terminal/src/features/talk/index.ts).

## What a feature declares

The type is in
[apps/terminal/src/features/feature.ts](../apps/terminal/src/features/feature.ts).

| Part       | What it does                                                            |
| ---------- | ----------------------------------------------------------------------- |
| `commands` | Slash commands. They show in the picker, `/help` and the system prompt. |
| `start`    | Runs once in a live session, given `auth_path`. Not called in the demo. |
| `mount`    | Runs once while the app starts. Returns the parts below.                |
| `run`      | Handles the feature's commands: a message, a panel to open, or nothing. |
| `panel`    | Makes a panel by id, with `feature_panel(component, props)`.            |
| `key`      | Sees keys while the composer has them; returns true when it used one.   |
| `title`    | The composer's title while the feature is busy.                         |
| `dispose`  | Runs when the app closes.                                               |

## Boundaries

Files outside a feature folder reach it only through
`features/index.ts`, and features do not import each other.
`bun run check` reports any other import
([tools/checks/features.ts](../tools/checks/features.ts)).

## Not covered yet

The other commands are still in
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts) and
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte).
Features have no settings or browser-twin parts, and there is no way
to load a feature from outside the repository.
