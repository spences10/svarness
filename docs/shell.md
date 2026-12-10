---
title: Shell commands (run_command)
description:
  How the model runs shell commands, and what the environment and
  limits are.
---

# Shell commands

The model runs commands with
`run_command {command, timeout_seconds?}`. Tool:
[packages/model/src/tools/command.ts](../packages/model/src/tools/command.ts).
Runner: [packages/local/src/shell.ts](../packages/local/src/shell.ts).
Run flow:
[packages/core/src/command-run.ts](../packages/core/src/command-run.ts).

Every command runs at once. To stop or ask before one, add an
extension that handles `tool_call` (see
[extensions](extensions.md#your-own-extensions)).

## Running

- `bash -c` (`sh -c` without bash) in the workspace root, in its own
  process group, with no stdin.
- Timeout: default 120 s, at most 600 s. Esc, the turn ending and the
  timeout send SIGTERM to the group, then SIGKILL after 2 s.
- Background jobs (`cmd &`) are stopped when the shell exits: what is
  left of its process group gets SIGKILL. A dev server started with
  `&` does not keep running; start it yourself instead.
- Output: stdout and stderr together, the last 1 MiB kept. Results
  over 16 KB go to the context sidecar with a receipt; without the
  sidecar the model gets the last 16 KB.
- The reply shows the command, status, exit code and time, then
  `▶ Output (N lines)`. Click it, or press Ctrl+O for the newest
  command (its line ends with `· ^O`), to show the end of the output
  (Inline diff setting lines); click again to collapse it. A command
  that failed (non-zero exit, timed out or could not start) opens
  expanded. While a command runs the last 3 lines show live, then it
  collapses when it finishes. The header cuts a long command with `…`
  so the status, exit code and time stay in view; expanded, it shows
  the whole command. In the browser twin a finished command has the
  same `Output (N lines)` fold, with the command cut by `…` when
  closed. A running command opens with its full output, labelled
  `Output (live)`, and a failed one opens; the twin has no Ctrl+O.
  Sessions keep the last 16 KB of output.
- Output that is one source file is coloured by the file's language,
  in the terminal and the browser twin: `cat`, `head` or `tail` of one
  file (options `-n`, `-b`, `-s` for `cat`; a line count for `head`
  and `tail`) and `sed -n 'N,Mp' file`, with a known extension, a zero
  exit and under 16 KB of output. A `cat -n` line-number gutter is
  kept muted and is not coloured. A pipe, a redirect, a glob, a
  variable, several files or any other command shows plain output
  (`packages/view/src/command-source.ts`).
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
