---
title: Live widgets (watch and unwatch)
description: Live values in a reply or pinned beside the conversation.
---

# Live widgets

A widget is a tool result that stays reactive. The model starts one
with the `watch` tool; it shows in the reply as
`● live · file greet.ts · 3s`. The model reads the current value with
`read_widget` (instead of re-running a tool), moves it out of the
reply with `pin`, and stops it with `unwatch`.

You start one with `/watch <source> [key=value …]`, for example
`/watch file greet.ts`; it is pinned straight away. `/pin <id>` moves
a widget out of a reply, `/widgets` lists them, `/unwatch <id>` stops
and unpins one. With no id, `/unwatch` and Ctrl+X unpin the newest
pin; the `×` on a pinned widget does the same in the terminal and the
browser.

A live widget in a reply has a `pin` control in its header (`pin ^P`
in the terminal; click it in either app). Ctrl+P pins the newest live
widget still in its reply. A widget in a reply stays live until it is
pinned, unwatched by you or the model, or the conversation is rewound
past it.

## Pinned widgets

Pinned widgets stay visible while the conversation scrolls. A terminal
at least 110 columns wide stacks them in a column on the right; a
narrower one shows a strip above the composer (three rows, then
`+N more pinned`). The browser twin shows them in a column beside the
conversation, as the terminal does, below it on a narrow screen. A
widget a reply started stays in that reply until pinned. Pins are
saved with the session; resuming starts them again from their source
and arguments. Source:
[packages/app/src/widgets/pins.ts](../packages/app/src/widgets/pins.ts),
[apps/terminal/src/widgets/pinned-column.svelte](../apps/terminal/src/widgets/pinned-column.svelte).

## Sources and limits

| Source       | Arguments | Shows                                                   |
| ------------ | --------- | ------------------------------------------------------- |
| `file`       | `path`    | The file, re-read on change (100 ms debounce)           |
| `git_status` | none      | Branch and changed files (300 ms)                       |
| `check`      | none      | Your configured check, re-run on changes (500 ms)       |
| `usage`      | `scope`   | `session` or `workspace` totals, refreshed after a turn |

`/watch` also takes a short source name when only one source starts
with it (`/watch git` is `git_status`) and `status` for `git_status`.
In the terminal, Tab after `/watch ` completes source names, then the
`key=` arguments the source takes. Source:
[packages/app/src/watch-completion.ts](../packages/app/src/watch-completion.ts).

Check widgets in replies follow the [check display](check.md). A pin
in a column uses the compact preview; click the check result to see
more. The one-line strip shows the verdict and exit code. Source:
[packages/ui/src/widget-box.svelte](../packages/ui/src/widget-box.svelte),
[apps/terminal/src/widgets/pinned-strip.svelte](../apps/terminal/src/widgets/pinned-strip.svelte).

Limits:

- No model-supplied commands. `git_status` runs one fixed
  `git status`; `check` runs only what `/check` set.
- Only workspace files are watched for changes.
- Text the model reads is at most 16 KiB. `file` keeps 200 lines (the
  terminal draws 40); `check` keeps the last 40.
- Changes under `.git` (except `HEAD`, `index`) and `node_modules` do
  not refresh. A check that writes into the workspace re-triggers
  itself. A new change aborts a running check; one check runs at a
  time.
- Widgets end on new session, rewind past them, or quit. A resumed
  session shows a reply's widgets as `● ended` with their last value.

Source:
[packages/local/src/widgets.ts](../packages/local/src/widgets.ts),
[packages/model/src/tools/widget.ts](../packages/model/src/tools/widget.ts),
[packages/app/src/commands/widget-commands.ts](../packages/app/src/commands/widget-commands.ts).
