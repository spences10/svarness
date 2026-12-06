---
title: Shell commands (run_command)
description:
  How the model runs shell commands, when they are reviewed, and what
  the environment and limits are.
---

# Shell commands

The model runs commands with
`run_command {command, timeout_seconds?}`. Tool:
[packages/model/src/command-tool.ts](../packages/model/src/command-tool.ts).
Runner: [packages/local/src/shell.ts](../packages/local/src/shell.ts).
Review flow:
[packages/core/src/command-run.ts](../packages/core/src/command-run.ts).

## Review

| Shell review (F2)          | Auto mode                    | Ask mode |
| -------------------------- | ---------------------------- | -------- |
| Follow edit mode (default) | runs at once                 | reviewed |
| Always review              | reviewed, except allowlisted | reviewed |

- The review panel shows the exact command, the folder it runs in and
  why it is reviewed. Enter runs it, A runs it and switches the edit
  mode to auto, Esc declines. The browser twin offers Run, Run all and
  Decline.
- A in Always review mode switches the edit mode only; later commands
  are still reviewed.
- The model is told which rule is on (tool description).

## Allowlist (Always review only)

Shell allowlist (F2): comma-separated first words of a command.
Defaults: `git status`, `git diff`, `git log`, `git show`, `ls`,
`pwd`. `!entry` removes a default. `git status` allows
`git status --short`, not `git stash`. Source:
[packages/local/src/command-policy.ts](../packages/local/src/command-policy.ts).

A command skips review only if all of these hold:

- It uses only letters, digits, spaces and `. / : = @ % + , ^ ~ - _`.
  No quotes, `$`, backticks, globs, redirects, pipes, `;`, `&`,
  newlines or tabs.
- Its first words match an entry.
- Every word (and each part split on `=` and `:`) that is not an
  option resolves inside the workspace and not on the secrets
  denylist, also after symlinks. A part starting with `~` fails.
- No `--output`, `--ext-diff`, `--textconv` or `--exec` option.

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
- The reply shows the command, status, exit code, time and the end of
  its output (Inline diff setting lines), live while it runs. Sessions
  keep the last 16 KB of output.
- Telemetry (`command_runs`) keeps the command, status, exit code and
  timing, never output.

## Environment

- Variables matching Hidden env vars are removed. Defaults: `*TOKEN*`,
  `*SECRET*`, `*PASSWORD*`, `*PASSWD*`, `*API_KEY*`, `*APIKEY*`,
  `*_KEY`, `*CREDENTIAL*`, `*PRIVATE*`, `AWS_*`, `AZURE_*`,
  `GOOGLE_APPLICATION_CREDENTIALS`, `OPENAI_*`, `ANTHROPIC_*`,
  `GEMINI_*`, `GH_TOKEN`, `GITHUB_TOKEN`, `NPM_TOKEN`, `DATABASE_URL`,
  `SVARNESS_*`. Globs on the name, case ignored; `!entry` removes a
  default.
- Always kept: `SSH_AUTH_SOCK`, `SSH_AGENT_PID`, `GPG_AGENT_INFO`,
  `GPG_TTY`, so an approved `git push` or signed commit works.
- Set: `TERM=dumb`, `NO_COLOR=1`, `PAGER=cat`, `GIT_PAGER=cat`,
  `GIT_EDITOR=true`, `GIT_TERMINAL_PROMPT=0`.

## Limits

- File guardrails do not constrain shell commands. A command can read
  any file your user can, including denylisted ones, and write
  anywhere. Hiding variables stops `env` from printing keys; it does
  not stop a command from reading a credential file.
- Commands run as you, with your network access. Use ask mode or
  Always review when you want to see each one first.
