---
title: Slash commands
description: Every slash command, what it does and where it lives.
---

# Slash commands

Type `/` in the composer to filter. Tab completes without running;
Enter runs. Registry and handlers:
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts).

While a reply runs, these commands wait until it ends and are then run
in order, as queued messages are: `/history`, `/resume`, `/new`,
`/name`, `/reload`, `/undo`, `/rewind`, `/compact`, `/login` and
`/logout`. The picker marks them "after the reply". The rest run at
once.

| Command          | Does                                                            | Page               |
| ---------------- | --------------------------------------------------------------- | ------------------ |
| `/help`          | Browse commands                                                 | this page          |
| `/settings`      | Open settings (F2)                                              | settings           |
| `/theme`         | Choose a color theme (F6)                                       | settings           |
| `/mode`          | Toggle auto-apply / ask before each edit (Shift+Tab)            | edit-modes         |
| `/check`         | Set the check run after edits; empty clears                     | check              |
| `/suggest`       | Next-prompt suggestion: on, off, or empty to show it            | settings           |
| `/tools`         | Show workspace tools and limits                                 | this page          |
| `/guardrails`    | Show the guardrails policy and where each entry is from         | guardrails         |
| `/history`       | Resume a saved session in this workspace                        | sessions           |
| `/resume`        | Same as `/history`                                              | sessions           |
| `/new`           | Start a fresh workspace session                                 | sessions           |
| `/name`          | Name this session; empty shows the current name                 | sessions           |
| `/reload`        | Build the app again in place, reopening this session            | sessions           |
| `/undo`          | Revert the last turn's file changes (Ctrl+Z)                    | undo-rewind-branch |
| `/rewind`        | Go back to an earlier turn, or branch (Esc Esc)                 | undo-rewind-branch |
| `/compact`       | Summarise older turns to free context; text is focus            | compaction         |
| `/usage`         | Show model and tool usage                                       | usage              |
| `/observability` | Show the tool and request log: 24h, 7d, 30d, all                | observability      |
| `/skills`        | List agent skills and which were loaded                         | skills             |
| `/context`       | Show what fills the context, and its AGENTS.md files            | skills             |
| `/trust`         | Decide whether this folder may start its own MCP servers        | trust              |
| `/watch`         | Pin a live widget; Tab lists the sources                        | widgets            |
| `/widgets`       | List live widgets                                               | widgets            |
| `/unwatch`       | Stop and unpin a widget by id (^X: the newest pin)              | widgets            |
| `/pin`           | Move a live widget from a reply to the pinned area              | widgets            |
| `/agents`        | List the agents, or open one by name (↓ in the composer)        | agents             |
| `/web`           | Open this session in your browser                               | web                |
| `/model`         | Choose the provider and model                                   | providers          |
| `/login`         | Add an API key or sign in to a provider                         | providers          |
| `/logout`        | Remove stored provider credentials                              | providers          |
| `/mcp`           | MCP servers: list, reconnect, enable, disable, login, logout    | mcp                |
| `/talk`          | Dictate into the composer; setup, on, off, forget, status       | talk               |
| `/sandbox`       | Sandbox providers for agents: key, forget, clean, probe, status | sandboxes          |
| `/codemode`      | Run read-only workspace JavaScript, without a model             | this page          |

## /tools

Model tools: `read`, `list`, `codemode`, `edit_file`, `write_file`,
`run_command` (see `tools_help` in commands.ts). File access follows
the guardrails page (secrets denylist, outside-workspace review);
commands follow the shell page. `read` takes single-link UTF-8 text
files up to 1 MiB; `list` returns at most 100 entries. When `read` or
`list` fails, the model gets a message naming the path as it wrote it
and what to do next for: not found, a directory (read) or not a
directory (list), a path the policy refuses (no reason given), a file
over 1 MiB, and a malformed path. Any other error (binary data, hard
links, special files, system faults) is hidden and the model gets a
generic failure. Source:
[packages/local/src/workspace-tools.ts](../packages/local/src/workspace-tools.ts).

## /codemode

`/codemode return await tools.list({path:'.'})` runs JavaScript in a
QuickJS VM with only `tools.read({path})` and `tools.list({path})`. No
shell, writes, environment or network. Limits: 2 s of script time, 16
MiB heap, 16 tool calls. `tools.read` returns the file text and
`tools.list` one string with an entry per line. The model's `codemode`
tool can also call the tools of connected MCP servers
([mcp](mcp.md#codemode)); time spent waiting on them does not count
toward the 2 s. When the model calls `codemode` and the run fails, the
error message (limit, script error or bad `tools` call, secrets
masked, at most 500 characters) is the tool result. Source:
[packages/local/src/codemode.ts](../packages/local/src/codemode.ts).

## Unknown commands

`/name` with no handler fails with "Unknown command"; `/` alone is
`/help`.
