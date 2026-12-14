---
title: Project trust (/trust)
description:
  Whether a folder's own files may start programs, decided once per
  folder and saved.
---

# Project trust

A trusted folder may load its own files that start programs: MCP
servers added by `<workspace>/.svarness/mcp.json` (see mcp), and the
extension files in `<workspace>/.svarness/extensions/` (see
[custom extensions](custom-extensions.md); `/extensions` lists what
loaded). Until the folder is trusted, `mcp.json` may only set
`enabled` and `timeout` on servers from your user file, and no project
extension loads.

Verifying or running a [replay in chat](workflows.md#save-a-replay)
requires project trust because setup and checks run as you. If trust
is undecided, svarness asks then. In the shell, `svarness eval verify`
and `svarness eval run` check trust for
[cases inside the project](evals.md#run-on-your-own-project) using
steps 2 to 4 below. They can't ask, so an undecided folder needs
`--approve`, a saved answer from `/trust` or the setting.

Trust does not limit what the model's tools do. It decides which
project files load.

## The decision

The first that applies wins:

1. An answer given in this session, to the question below or `/trust`.
2. `--approve` or `--no-approve` on the command line, for this run.
3. A saved decision for the folder or its closest parent.
4. The Project trust setting (F2 Approvals): Ask (default), Always,
   Never. Always or Never means the question is never asked.

[Saved decisions](../packages/model/src/trust.ts) live in `trust.json`
beside `auth.json` (`$XDG_CONFIG_HOME/svarness/`, else
`~/.config/svarness/`). Each key is a real folder path. A value of
`true` trusts the folder, `false` denies trust and `null` leaves it
undecided. Removing a decision deletes that key. Reads and writes use
`trust.json.lock`. An invalid file is not overwritten.

## The question

When the session starts, `.svarness/mcp.json` adds servers or
`.svarness/extensions/` holds extensions and nothing has decided yet,
svarness asks once. It uses the same picker as a
[question from the model](ask-user.md).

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

- [Project instructions and skills](skills.md) are text for the model.
  The Project context setting (F2) turns off the project's files.
- The language servers are fixed commands in
  [packages/lsp/src/servers.ts](../packages/lsp/src/servers.ts), not
  set by a project file.

## Code

- The decision and the question:
  [packages/app/src/trust.ts](../packages/app/src/trust.ts).
- The decision without a question (steps 2 to 4), shared with eval:
  `decide_trust` in
  [packages/model/src/trust.ts](../packages/model/src/trust.ts).
- The eval cases' check:
  [packages/eval/src/eval-trust.ts](../packages/eval/src/eval-trust.ts).
- What a trusted project file may add:
  [packages/mcp/src/config.ts](../packages/mcp/src/config.ts).
