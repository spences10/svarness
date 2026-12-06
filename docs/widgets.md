---
title: Live widgets (watch and unwatch)
description: Pin live values in a reply or below the conversation.
---

# Live widgets

A widget is a tool result that stays reactive. The model pins one with
the `watch` tool; it shows in the reply as
`● live · file greet.ts · updated 3s ago`. The model reads the current
value with `read_widget` (instead of re-running a tool) and stops it
with `unwatch`.

You pin one with `/watch <source> [key=value …]`, for example
`/watch file greet.ts`; it appears below the conversation. `/widgets`
lists them, `/unwatch <id>` stops one.

| Source       | Arguments | Shows                                                   |
| ------------ | --------- | ------------------------------------------------------- |
| `file`       | `path`    | The file, re-read on change (100 ms debounce)           |
| `git_status` | none      | Branch and changed files (300 ms)                       |
| `check`      | none      | Your configured check, re-run on changes (500 ms)       |
| `usage`      | `scope`   | `session` or `workspace` totals, refreshed after a turn |

Limits:

- No model-supplied commands. `git_status` runs one fixed
  `git status`; `check` runs only what `/check` set.
- `file` uses the workspace read path: private names, traversal and
  symlinks are refused.
- Text the model reads is at most 16 KiB. `file` keeps 200 lines (the
  terminal draws 40); `check` keeps the last 40.
- Changes under `.git` (except `HEAD`, `index`) and `node_modules` do
  not refresh. A check that writes into the workspace re-triggers
  itself. A new change aborts a running check; one check runs at a
  time.
- Widgets end on new session, resume, rewind past them, or quit.

Source:
[packages/local/src/widgets.ts](../packages/local/src/widgets.ts),
[packages/model/src/widget-tools.ts](../packages/model/src/widget-tools.ts),
`parse_watch` in
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts).
