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
- [Compact activity](settings.md#appearance) shows the running command
  and groups successful commands by reply. Click the summary to see
  commands in order, with status, exit code and time. A running card
  shows the last three lines. Failed commands open with output
  visible.
- Click `▶ Output` to toggle a command's output. Ctrl+O toggles the
  newest command with output, even inside a closed summary. The
  terminal shows the last Inline diff lines
  ([command-view.svelte](../packages/ui/src/command-view.svelte)).
- Output that is one source file is coloured by the file's language,
  in the terminal and the browser twin: `cat`, `head` or `tail` of one
  file (options `-n`, `-b`, `-s` for `cat`; a line count for `head`
  and `tail`) and `sed -n 'N,Mp' file`, with a known extension, a zero
  exit and under 16 KB of output. A `cat -n` line-number gutter is
  kept muted and is not coloured. A pipe, a redirect, a glob, a
  variable, several files or any other command shows plain output
  (`packages/view/src/command-source.ts`).
- For replay, [session history](sessions.md) keeps the command line
  and the last 16,384 characters of output in `messages.parts_json`
  under `commands` ([history](../packages/history/src/index.ts)).
  [Telemetry](usage.md) records the outcome separately.

## Environment

- Variables matching Hidden env vars are removed: credential-like name
  globs (tokens, secrets, keys, cloud and provider prefixes,
  `SVARNESS_*`). Globs on the name, case ignored; `!entry` removes a
  default. Defaults: `default_hidden_env` in
  [packages/workspace-host/src/env.ts](../packages/workspace-host/src/env.ts).
- Always kept: the SSH and GPG agent variables (`kept_env` in
  [packages/local/src/shell.ts](../packages/local/src/shell.ts)), so
  `git push` or a signed commit works.
- Set: `TERM=dumb`, `NO_COLOR=1`, `PAGER=cat`, `GIT_PAGER=cat`,
  `GIT_EDITOR=true`, `GIT_TERMINAL_PROMPT=0`.

## Limits

- Nothing checks what a command does. It can read any file your user
  can and write anywhere. Hiding variables stops `env` from printing
  keys; it does not stop a command from reading a credential file.
- Commands run as you, with your network access.
