---
title: Language servers (lsp_* tools)
description:
  The model asks language servers for diagnostics, types, definitions,
  references and symbols, and gets the diagnostics of changed files
  after each turn.
---

# Language servers

The model has five tools backed by a language server on your machine.
They are offered in a live session, not in the offline demo.

| Tool                   | Answers                                               |
| ---------------------- | ----------------------------------------------------- |
| `lsp_diagnostics`      | Errors and warnings for one or more files (up to 50). |
| `lsp_hover`            | The type and documentation at a position.             |
| `lsp_definition`       | Where the symbol at a position is defined.            |
| `lsp_references`       | Where it is used.                                     |
| `lsp_document_symbols` | The functions, classes and variables of a file.       |

Positions are zero-based `line` and `character`. Locations come back
as `path:line:column`, one-based. Files must be inside the workspace.

## Servers

Servers are found on `PATH`, one per language:

| Files                                                 | Command                              |
| ----------------------------------------------------- | ------------------------------------ |
| `.ts` `.tsx` `.mts` `.cts` `.js` `.jsx` `.mjs` `.cjs` | `typescript-language-server --stdio` |
| `.svelte`                                             | `svelteserver --stdio`               |
| `.py`                                                 | `pyright-langserver --stdio`         |
| `.go`                                                 | `gopls serve`                        |
| `.rs`                                                 | `rust-analyzer`                      |

The list is `servers` in
[packages/lsp/src/servers.ts](../packages/lsp/src/servers.ts).
`typescript-language-server` needs `typescript` installed in the
workspace.

- A server starts the first time a file of its language is used, in
  the nearest folder with a project file (`package.json`,
  `tsconfig.json`, `svelte.config.js`, ...), and stays open until
  svarness exits.
- A server that cannot start is reported once, with how to install it,
  and is not started again that session. Later calls get a short
  "reported earlier" answer.
- A server runs as your account with a short allowlist of your
  environment variables, `kept_env` in
  [packages/lsp/src/session.ts](../packages/lsp/src/session.ts), and
  any `LC_*`. [Hidden env vars](shell.md#environment) removes matching
  names from that list at each server start.

## A result is clean only when the server says so

`lsp_diagnostics` reports `no diagnostics` only when the server sent
an empty list for the file's current text. Each change of the text
gets a new document version, and diagnostics for an earlier version
are dropped. If nothing arrives within `wait_ms` (default 1500) the
file is reported as `validation incomplete`, counted apart in the
summary, and never treated as a pass. This applies whether the server
publishes diagnostics or answers a request. A JSON-RPC error on that
request counts as `failed`
([client.ts](../packages/lsp/src/client.ts)).

## After a turn that changed files

When a turn applied changes (`edit_file`, `write_file`), svarness runs
the [check command](check.md) if one is set, then asks the language
servers about the changed files that have one. With
[compact activity](settings.md#appearance), click Diagnostics to see
the per-file report in either screen, including in saved sessions.
Expanded shows it inline. The model reads the full report in both
modes.

[Agents](agents.md) in the coordinator's checkout share its language
servers. Worktree and sandbox agents run the configured check in their
own workspace and get no language-server report from the coordinator
([agent-options.ts](../packages/team/src/agent-options.ts)).

Each path counts once. A server that cannot start has one warning
listing all the files it could not check. If a turn has only
previously reported startup failures, there is no report. Otherwise
those files count as failed too. See
[report.ts](../packages/lsp/src/report.ts) and
[diagnostics.ts](../packages/lsp/src/diagnostics.ts).

Files changed by a shell command are not tracked. A reply with no
changed file that has a server shows nothing.

## Code

- The client, tools and report:
  [packages/lsp/src](../packages/lsp/src/index.ts).
- The extension:
  [apps/terminal/src/extensions/lsp](../apps/terminal/src/extensions/lsp/index.ts).
- The turn-end hook:
  [packages/core/src/turn-checks.ts](../packages/core/src/turn-checks.ts).
- Transcript display:
  [packages/view/src/reply-activity.ts](../packages/view/src/reply-activity.ts).
- It has no browser part of its own; see `web` in the extension.
