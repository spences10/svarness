---
title: Slash commands
description: Every slash command, what it does and where it lives.
---

# Slash commands

Type `/` in the composer to open the command list. The rows unfold
unless [Reduce motion](settings.md) is on. Typing filters immediately.
Tab completes without running; Enter runs. The table lists the
[core commands](../packages/app/src/commands/commands.ts) and
[bundled commands](../packages/app/src/extensions/commands.ts).
Turning off a [bundled extension](settings.md#extensions) removes its
commands after `/reload`. Their names stay reserved.

While a reply runs, these commands wait until it ends and are then run
in order, as queued messages are: `/history`, `/resume`, `/new`,
`/fork`, `/reload`, `/undo`, `/rewind`, `/eval`, `/compact`, `/login`,
`/logout` and `/skill:name`.
[Custom commands](custom-extensions.md#add-a-command-and-an-f2-setting)
can also wait by setting `changes: true`. The picker marks waiting
commands "after the reply". The rest run at once.

| Command          | Does                                                                                        | Page               |
| ---------------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `/help`          | Browse commands                                                                             | this page          |
| `/settings`      | Open settings (F2)                                                                          | settings           |
| `/theme`         | Choose a color theme (F6)                                                                   | settings           |
| `/suggest`       | Next-prompt suggestion: on, off, or empty to show it                                        | settings           |
| `/tools`         | Show workspace tools and limits                                                             | this page          |
| `/history`       | Resume a saved session in this workspace                                                    | sessions           |
| `/resume`        | Same as `/history`                                                                          | sessions           |
| `/new`           | Start a fresh workspace session                                                             | sessions           |
| `/fork`          | Switch to a copy of this conversation; add a name with `/fork alternative-design`           | undo-rewind-branch |
| `/session`       | Show this session’s ID, name and workspace                                                  | sessions           |
| `/name`          | Name this session; empty shows the current name                                             | sessions           |
| `/reload`        | Reopen this session in place, applying extension edits and pending switches                 | sessions           |
| `/undo`          | Revert the latest turn with applied edits (Ctrl+Z)                                          | undo-rewind-branch |
| `/rewind`        | Go back to an earlier turn, or branch (Esc Esc)                                             | undo-rewind-branch |
| `/eval`          | Show workflow comparisons · `recommend`, `save`, `turns`, `help`                            | evals              |
| `/compact`       | Summarise older turns to free context; text is focus                                        | compaction         |
| `/usage`         | Show model and tool usage                                                                   | usage              |
| `/observability` | Open the dashboard in your browser · tui for terminal trace · 24h, 7d, 30d, all for reports | observability      |
| `/storage`       | Show the database file, its size and row counts; `compact` shrinks it                       | sessions           |
| `/skills`        | List reusable workflows, skills and which were loaded                                       | skills             |
| `/skill:name`    | Send the named skill with an optional request; Tab completes the name                       | skills             |
| `/context`       | Show what fills the context, and its AGENTS.md files                                        | skills             |
| `/trust`         | Decide whether this folder may add MCP servers and load extensions                          | trust              |
| `/extensions`    | Show current and pending switches, loaded files and errors                                  | custom-extensions  |
| `/watch`         | Pin a live widget; Tab lists the sources                                                    | widgets            |
| `/widgets`       | List live widgets                                                                           | widgets            |
| `/unwatch`       | Stop and unpin a widget by id (^X: the newest pin)                                          | widgets            |
| `/pin`           | Move a live widget from a reply to the pinned area                                          | widgets            |
| `/agents`        | Browse agents, or open one by name                                                          | agents             |
| `/room`          | Manage rooms, send to `@name` or `@all`, follow `/room history` or open `/room plan`.       | agents             |
| `/model`         | Choose the session model; `/model default` saves it for new sessions                        | providers          |
| `/login`         | Add an API key or sign in to a provider                                                     | providers          |
| `/logout`        | Remove stored provider credentials                                                          | providers          |
| `/mcp`           | MCP servers: list, reconnect, enable, disable, login, logout                                | mcp                |
| `/talk`          | Dictate into the composer; setup, on, off, forget, status                                   | talk               |
| `/sandbox`       | Sandbox providers for agents: key, forget, clean, probe, status                             | sandboxes          |

## /tools

`/tools` lists the tools available to the model.
[Local file tools](../packages/local/src/workspace-tools.ts) use your
account's permissions and follow symlinks. `read` accepts a one-based
line `offset` and a `limit` for paging through text. `list` accepts an
entry `limit`. See [file edits](file-edits.md) for writes and
[shell commands](shell.md) for `run_command`.

With Workflows enabled, ask the main agent to
[save a replay or compare models](workflows.md). `workflow_advice`
reads existing results. `workflow` can inspect, save, verify, preview
or run a replay.

## Codemode

`codemode` runs JavaScript in QuickJS. Scripts can call the session's
file and shell tools and the [MCP](mcp.md#codemode) and extension
tools exposed to scripts. `tools.list` returns one string with an
entry per line. A script can change files and run commands. Calls go
through the same
[extension hooks](../packages/model/src/tools/dispatch.ts) as direct
calls. Esc cancels the run. The
[script runtime](../packages/local/src/codemode.ts) allows 256 MiB per
worker, with no default script deadline.

Each completed call has a `codemode` row with its status and duration.
Click the row or press Ctrl+O for the newest output. The row shows
highlighted JavaScript, then the result with JSON highlighting when
applicable. Failed calls open automatically. The script and result are
masked for secrets before being shown and saved. See
[command-view.svelte](../packages/ui/src/command-view.svelte) and
[reply-telemetry.ts](../packages/core/src/reply-telemetry.ts).

## Unknown commands

A command outside the
[session list](../apps/terminal/src/extensions/index.ts) and the
[skill catalogue](skills.md#use-a-skill-by-name) is unknown. `/` alone
is `/help`.
