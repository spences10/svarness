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
| Review destructive         | reviewed if destructive      | reviewed |
| Always review              | reviewed, except allowlisted | reviewed |

- The review panel shows the exact command, the folder it runs in and
  why it is reviewed; with Review destructive, the rule that matched.
  Enter runs it, A runs it and switches the edit mode to auto, Esc
  declines. The browser twin offers Run, Run all and Decline.
- A in Always review mode switches the edit mode only; later commands
  are still reviewed.
- The model is told which rule is on (tool description).

## Review destructive

A command is destructive when it may destroy work Git cannot restore.
Rules:
[packages/local/src/destructive/rules.ts](../packages/local/src/destructive/rules.ts).

- The command line is split into the commands it runs: pipelines, `;`,
  `&&`, `$(...)`, backticks, and wrappers such as `sudo`, `env`,
  `xargs`, `sh -c`, `eval` and `find -exec`. Heredoc bodies are
  skipped
  ([shell-words.ts](../packages/local/src/destructive/shell-words.ts)).
- Deletes and overwrites (`rm`, `rmdir`, `shred`, `unlink`, `git rm`,
  `sed -i`, `>` redirects) are reviewed unless every path is a clean
  tracked file, does not exist, or is an absolute path in the system
  temp folder outside the repository. Untracked, ignored or changed
  files, the repository root or `.git`, paths outside the repository,
  and paths the shell expands (globs, variables) are reviewed.
- `git reset --hard`, `git checkout .` and `git restore .` are
  reviewed when tracked files have uncommitted changes.
- Always reviewed: `git clean -f`, force pushes (`--force`, `-f`,
  `+ref`), remote ref deletion, `git stash drop` and `clear`,
  `git branch -D`, `git rm -f`, `find -delete`, `rsync --delete`,
  `truncate -s 0`, `dd of=`, disk tools, destructive Prisma and SQL
  CLI commands, `dropdb`, Redis flushes, `docker system prune`,
  `terraform destroy`, `aws s3 rm --recursive` and `kubectl delete`.
- Git is asked with `git rev-parse`, then `git status` and
  `git ls-files` on the named paths, each call limited to 2 s and 4
  MiB of output
  ([git-state.ts](../packages/local/src/destructive/git-state.ts)). A
  failed call, or more than 64 paths, counts as unknown and is
  reviewed.
- It reads intent, not what will run: aliases, functions, scripts and
  command names built at run time are not seen.

## Allowlist (Always review only)

Shell allowlist (F2): comma-separated first words of a command, added
to read-only defaults (`default_shell_allowlist` in
[packages/local/src/command-policy.ts](../packages/local/src/command-policy.ts)).
`!entry` removes a default. `git status` allows `git status --short`,
not `git stash`. The setting's hint in the panel lists the defaults.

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
  file), so an approved `git push` or signed commit works.
- Set: `TERM=dumb`, `NO_COLOR=1`, `PAGER=cat`, `GIT_PAGER=cat`,
  `GIT_EDITOR=true`, `GIT_TERMINAL_PROMPT=0`.

## Limits

- A coding rule with target `command` stops a matching command before
  review; the model gets the rule's reason (see rules).
- A command that names `guardrails.json` or the `.svarness` folder is
  reviewed in every edit mode: policy files change only when you ask
  (see guardrails).
- File guardrails do not constrain shell commands. A command can read
  any file your user can, including denylisted ones, and write
  anywhere. Hiding variables stops `env` from printing keys; it does
  not stop a command from reading a credential file.
- Commands run as you, with your network access. Use ask mode or
  Always review when you want to see each one first; Review
  destructive catches only the commands its rules name.
