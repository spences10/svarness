---
title: Guardrails (file access policy)
description:
  What the model may read and write, the secrets denylist and
  outside-workspace writes.
---

# Guardrails

Policy:
[packages/local/src/guardrails.ts](../packages/local/src/guardrails.ts).
Applied by
[packages/local/src/workspace-tools.ts](../packages/local/src/workspace-tools.ts).

1. Reads (`read`, `list`, codemode, views, the `file` widget): any
   path (workspace-relative, absolute or `~/…`) except the secrets
   denylist.
2. Writes inside the workspace follow the edit mode (auto or ask).
3. Writes outside the workspace are always reviewed, even in auto
   mode, unless the Outside writes setting (F2) is Follow edit mode.
4. Denylisted paths are never read, listed or written. Listings hide
   them.

These rules cover the file tools only. Shell commands (`run_command`)
are not constrained by them: a command can read a denylisted file or
write anywhere. Commands follow the edit mode, or Shell review; see
shell.

Checks:

- The denylist is matched on the path as named (after `~`, `.`, `..`)
  and on its real path after symlinks. Folders above the workspace
  count too, so launching inside `~/.ssh` exposes nothing.
- Hard-linked files are refused, except reads where the path and the
  real path are both inside `node_modules`. Writes never go through a
  hard link.
- Files open by walking directory descriptors without following
  symlinks. A write is resolved once, reviewed on that path, then
  written by that path.
- Writes are compare-and-swap against the file the model last read.
- Filename checks are not secret scanning. Only let the model read
  files you are happy to send to the provider.

Default denylist entries are globs for one path component (or several
when they contain `/`; a leading `/` anchors at the root), case
insensitive, no implicit suffix: `.git`, `.ssh`, `.gnupg`, `.aws`,
`.kube`, `.docker`, `.env`, `.env.*`, `*.env`, `.npmrc`, `.netrc`,
`.pgpass`, `auth.json`, `credentials`, `credentials.json`, `secrets`,
`id_rsa*` and other key names, `*.pem`, `*.key`, `*.pfx`, `*.tfstate`,
shell history files, browser profiles, `/proc`, `/dev`.
`.env.example`, `.env.sample` and `.env.template` are allowed. The
full list is in guardrails.ts.

Change it in F2: Secrets denylist takes comma-separated entries, for
example `*.sqlite, notes/private`; `!name` removes a default
(`!.git`). Changes apply on the next tool call.
