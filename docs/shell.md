---
title: Shell commands (!, !! and run_command)
description:
  Run a command in the composer, choose whether to share the output
  and check the shell environment and limits.
---

# Shell commands

## From the composer

In the main chat, type a command and press Enter. A space after the
prefix is optional. The composer border changes colour and shows
whether the output will be shared with the model or kept local.
Neither command asks the model for a reply.

| Example           | Where the result goes                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `! pnpm run test` | The command, exit status and output tail are saved in the session and included with your next prompt.                      |
| `!! git status`   | The command and output appear only in the current terminal session. Switching sessions, reloading or quitting clears them. |

[Composer commands](../packages/app/src/composer/controller.svelte.ts)
run in the workspace, not in an agent's directory. Output opens as it
arrives. Ctrl+O toggles it. Both prefixes run immediately, even while
the model replies. Esc stops the newest running composer command
without stopping the reply. `!` adds its result after the current
turn, not to the request in progress. Automatic
[queue delivery](queue.md) waits for running commands to finish. Both
prefixes use the same shell environment and 120-second timeout. `!!`
keeps the command out of the conversation, not its effects: files it
changes are still on disk. `/undo` does not revert shell edits.

## From the model

The model runs commands with
`run_command {command, timeout_seconds?}`. Tool:
[packages/model/src/tools/command.ts](../packages/model/src/tools/command.ts).
Runner: [packages/local/src/shell.ts](../packages/local/src/shell.ts).
Run flow:
[packages/core/src/command-run.ts](../packages/core/src/command-run.ts).

To stop or ask before a model command, add an extension that handles
`tool_call` (see
[custom extensions](custom-extensions.md#ask-before-a-shell-command)).
Commands you type with `!` or `!!` are not model tool calls and do not
trigger these hooks.

## Running

- `bash -c` (`sh -c` without bash) in the workspace root, in its own
  process group, with no stdin.
- Timeout: default 120 s, at most 600 s. Esc, the turn ending and the
  timeout send SIGTERM to the group, then SIGKILL after 2 s.
- Background jobs (`cmd &`) are stopped when the shell exits: what is
  left of its process group gets SIGKILL. A dev server started with
  `&` does not keep running; start it yourself instead.
- The local runner combines stdout and stderr and keeps the last
  1,048,576 UTF-16 code units. For large model results, see the
  [context sidecar](context-sidecar.md).
- Each command updates in place as it finishes. Click its row to show
  the full command and output. Failed commands open automatically.
  Click the row or the output to close it. Drag to select text without
  closing it. The composer shows `Working…` and the elapsed time. Read
  paths appear only in the live session, not on resume.
- Ctrl+O toggles the running command or the newest output. The
  [terminal](../packages/ui/src/command-view.svelte) shows the last
  Inline diff lines.
  [Saved commands](../packages/history/src/index.ts) keep the last
  16,384 UTF-16 code units.
- Output that is one source file is coloured by the file's language:
  `cat`, `head` or `tail` of one file (options `-n`, `-b`, `-s` for
  `cat`; a line count for `head` and `tail`) and `sed -n 'N,Mp' file`,
  with a known extension, a zero exit and fewer than 16,384 UTF-16
  code units of output. A `cat -n` line-number gutter is kept muted
  and is not coloured. A pipe, a redirect, a glob, a variable, several
  files or any other command shows plain output
  (`packages/presentation/src/command-source.ts`).
- Telemetry (`command_runs`) keeps the command, status, exit code and
  timing, never output.

## Environment

- Variables matching Hidden env vars are removed: credential-like name
  globs (tokens, secrets, keys, cloud and provider prefixes,
  `SVARNESS_*`). Globs on the name, case ignored; `!entry` removes a
  default. Defaults: `default_hidden_env` in
  [packages/local/src/shell.ts](../packages/local/src/shell.ts).
- Always kept: the SSH and GPG agent variables (`kept_env` in the same
  file), so `git push` or a signed commit works.
- Set: `TERM=dumb`, `NO_COLOR=1`, `PAGER=cat`, `GIT_PAGER=cat`,
  `GIT_EDITOR=true`, `GIT_TERMINAL_PROMPT=0`.

## Limits

- Nothing checks what a command does. It can read any file your user
  can and write anywhere. Hiding variables stops `env` from printing
  keys; it does not stop a command from reading a credential file.
- Commands run as you, with your network access.
