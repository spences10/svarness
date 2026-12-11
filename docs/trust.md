---
title: Project trust (/trust)
description:
  Whether a folder's own files may start programs, decided once per
  folder and saved.
---

# Project trust

A trusted folder may load its own files that start programs. Today
that is two things: MCP servers added by
`<workspace>/.svarness/mcp.json` (see mcp), and the extension files in
`<workspace>/.svarness/extensions/` (see
[extensions](extensions.md#your-own-extensions); `/extensions` lists
what loaded). Until the folder is trusted, `mcp.json` may only set
`enabled` and `timeout` on servers from your user file, and no project
extension loads.

`svarness eval run` applies the same decision to the cases in
`<workspace>/.svarness/evals/`, which run commands as you (see
[evals](evals.md#run-on-your-own-project)); it decides by steps 2 to 4
below, and has no question, so an undecided folder needs `--approve`,
a saved answer from `/trust` or the setting.

Trust does not limit what the model's tools do. It decides which
project files load.

## The decision

The first that applies wins:

1. An answer given in this session, to the question below or `/trust`.
2. `--approve` or `--no-approve` on the command line, for this run.
3. A saved decision for the folder or its closest parent.
4. The Project trust setting (F2 Approvals): Ask (default), Always,
   Never. Always or Never means the question is never asked.

Saved decisions live in `trust.json` beside `auth.json`
(`$XDG_CONFIG_HOME/svarness/`, else `~/.config/svarness/`), keyed by
real folder path. The file is read and written with Pi's
`ProjectTrustStore` from `@earendil-works/pi-coding-agent`. Pi's own
`~/.pi` files are not read.

## The question

When the session starts, `.svarness/mcp.json` adds servers or
`.svarness/extensions/` holds extensions and nothing has decided yet,
svarness asks once. The question shows in the terminal and in the
browser twin, the same way as a question from the model (see
ask-user); either answers it.

| Choice                  | Effect                                          |
| ----------------------- | ----------------------------------------------- |
| Trust                   | Saved for this folder                           |
| Trust the parent folder | Saved for the parent; this folder's entry goes  |
| Trust this session only | Not saved                                       |
| Do not trust            | Saved for this folder                           |
| Esc                     | Not trusted this session; asked again next time |

There is no parent choice when the parent is the filesystem root. Once
the answer trusts the folder, the MCP servers reload with the project
servers added and the project extensions load; a later answer that
takes trust away reloads them without.

## /trust

Says whether this folder is trusted and what decided it, then asks the
question again. If another question is waiting, answer it first.

## Files that are not covered

These load whatever the decision, because they do not start programs:

- `AGENTS.md`, `CLAUDE.md` and `.agents/skills` are text sent to the
  model. The Project context setting (F2) turns them off (see skills).
- The language servers are fixed commands in
  [packages/lsp/src/servers.ts](../packages/lsp/src/servers.ts), not
  set by a project file.
- The check command comes from you (`/check`, F2, or `-- CHECK`), not
  from a file in the folder.

## Code

- The decision and the question:
  [packages/app/src/trust.ts](../packages/app/src/trust.ts).
- The saved decisions:
  [packages/model/src/trust.ts](../packages/model/src/trust.ts).
- The decision without a question (steps 2 to 4), shared with eval:
  `decide_trust` in
  [packages/model/src/trust.ts](../packages/model/src/trust.ts).
- The eval cases' check:
  [packages/eval/src/eval-trust.ts](../packages/eval/src/eval-trust.ts).
- What a trusted project file may add:
  [packages/mcp/src/config.ts](../packages/mcp/src/config.ts).
