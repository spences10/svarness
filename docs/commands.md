---
title: Slash commands
description: Every slash command, what it does and where it lives.
---

# Slash commands

Type `/` in the composer to open the command list. The rows unfold
unless [Reduce motion](settings.md) is on. Typing filters immediately.
Tab completes without running; Enter runs. Registry and handlers:
[packages/app/src/commands/commands.ts](../packages/app/src/commands/commands.ts).

While a reply runs, these commands wait until it ends and are then run
in order, as queued messages are: `/history`, `/resume`, `/new`,
`/reload`, `/undo`, `/rewind`, `/eval`, `/compact`, `/login` and
`/logout`. The picker marks them "after the reply". The rest run at
once.

The [browser twin](web.md) lists the commands that only print a
message or change a setting or the session, and runs them in the
terminal's process with the same code: `/suggest`, `/tools`, `/new`,
`/session`, `/name`, `/undo`, `/eval`, `/compact`, `/usage`,
`/observability`, `/storage`, `/skills`, `/context`, `/watch`,
`/widgets`, `/unwatch` and `/pin`. The page shows the message; one
that changes the conversation is queued while a reply runs, as above.
`/model`, `/logout`, `/history`, `/resume` and `/theme` answer with a
list instead: the page opens the same picker above the composer, what
you type filters it, Up and Down move, Enter chooses and Esc closes.
With no matches, Enter leaves the filter in place instead of sending
it as a message
([chosen-list.svelte.ts](../apps/web/src/client/chosen-list.svelte.ts)).
The choice is applied in the terminal's process with the code the
terminal runs when you choose a row: a model sets the provider and
model, a stored login is removed (after the reply, while one runs), a
theme sets the Theme setting and the page follows, and a session is
resumed with the page's resume action. `/help` in the page opens the
`/` picker. Commands that open a panel (`/settings`, `/rewind`,
`/login`), ask a question (`/trust`), restart or start the app
(`/reload`, `/web`) and the extensions' commands run only in the
terminal. The page opens its own [agents picker](agents.md) for
`/agents`.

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
| `/session`       | Show this session’s ID, name and workspace                                                  | sessions           |
| `/name`          | Name this session; empty shows the current name                                             | sessions           |
| `/reload`        | Build the app again in place, reopening this session                                        | sessions           |
| `/undo`          | Revert the last turn's file changes (Ctrl+Z)                                                | undo-rewind-branch |
| `/rewind`        | Go back to an earlier turn, or branch (Esc Esc)                                             | undo-rewind-branch |
| `/eval`          | Save the latest turn that changed files as an eval case: `save`                             | evals              |
| `/compact`       | Summarise older turns to free context; text is focus                                        | compaction         |
| `/usage`         | Show model and tool usage                                                                   | usage              |
| `/observability` | Open the dashboard in your browser · tui for terminal trace · 24h, 7d, 30d, all for reports | observability      |
| `/storage`       | Show the database file, its size and row counts; `compact` shrinks it                       | sessions           |
| `/skills`        | List agent skills and which were loaded                                                     | skills             |
| `/context`       | Show what fills the context, and its AGENTS.md files                                        | skills             |
| `/trust`         | Decide whether this folder may start its own MCP servers                                    | trust              |
| `/extensions`    | List your own extensions and any that failed                                                | custom-extensions  |
| `/watch`         | Pin a live widget; Tab lists the sources                                                    | widgets            |
| `/widgets`       | List live widgets                                                                           | widgets            |
| `/unwatch`       | Stop and unpin a widget by id (^X: the newest pin)                                          | widgets            |
| `/pin`           | Move a live widget from a reply to the pinned area                                          | widgets            |
| `/agents`        | Browse agents, or open one by name                                                          | agents             |
| `/web`           | Open this session in your browser                                                           | web                |
| `/model`         | Choose the session model; `/model default` saves it for new sessions                        | providers          |
| `/login`         | Add an API key or sign in to a provider                                                     | providers          |
| `/logout`        | Remove stored provider credentials                                                          | providers          |
| `/mcp`           | MCP servers: list, reconnect, enable, disable, login, logout                                | mcp                |
| `/talk`          | Dictate into the composer; setup, on, off, forget, status                                   | talk               |
| `/sandbox`       | Sandbox providers for agents: key, forget, clean, probe, status                             | sandboxes          |

## /tools

Model tools: `read`, `list`, `codemode`, `edit_file`, `write_file`,
`run_command` (see `tools_help` in commands.ts). File tools read and
write any path the process can; commands follow the shell page. `read`
takes single-link UTF-8 text files up to 1 MiB; `list` returns at most
100 entries. When `read` or `list` fails, the model gets a message
naming the path as it wrote it and what to do next for: not found, a
directory (read) or not a directory (list), a file over 1 MiB, and a
malformed path. Any other error (binary data, hard links, special
files, system faults) is hidden and the model gets a generic failure.
Source:
[packages/local/src/workspace-tools.ts](../packages/local/src/workspace-tools.ts).

## Codemode

The model's `codemode` tool runs JavaScript in a QuickJS VM with only
`tools.read({path})` and `tools.list({path})`. No shell, writes,
environment or network. Limits: 2 s of script time, 16 MiB heap, 16
tool calls. `tools.read` returns the file text and `tools.list` one
string with an entry per line. It can also call the tools of connected
MCP servers ([mcp](mcp.md#codemode)); time spent waiting on them does
not count toward the 2 s. When the run fails, the error message
(limit, script error or bad `tools` call, at most 500 characters) is
the tool result. It is a tool for the model: there is no slash command
for it. Source:
[packages/local/src/codemode.ts](../packages/local/src/codemode.ts).

In the terminal and browser twin, each completed call has a `codemode`
row with its status and duration. Click the row or press Ctrl+O for
the newest output. The row shows highlighted JavaScript, then the
result with JSON highlighting when applicable. Failed calls open
automatically. The script and result are masked for secrets before
being shown and saved. See
[command-view.svelte](../packages/ui/src/command-view.svelte) and
[reply-telemetry.ts](../packages/core/src/reply-telemetry.ts).

## Unknown commands

`/name` with no handler fails with "Unknown command"; `/` alone is
`/help`.
