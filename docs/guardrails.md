---
title: Guardrails (file access policy)
description:
  What the model may read and write, the secrets denylist,
  outside-workspace writes and masking secrets in tool output.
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
shell. Masking (below) covers the output of every tool.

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

Default denylist entries (`default_denylist` in guardrails.ts) are
globs for one path component (or several when they contain `/`; a
leading `/` anchors at the root), case insensitive, no implicit
suffix. They cover VCS and credential folders, env files, key and
certificate files, state files, shell history, browser profiles and
`/proc` and `/dev`. `default_allowlist` in the same file lists the
names let through, such as `.env.example`.

Change it in F2: Secrets denylist takes comma-separated entries, for
example `*.sqlite, notes/private`; `!name` removes a default
(`!.git`). Changes apply on the next tool call.

## Masking secrets in tool output

While Mask secrets (F2) is on, the default, likely secrets in every
tool result are replaced before the model reads it, for example
`[REDACTED:GitHub Token]`. A field name, quotes, an authorization
scheme and a URL's scheme and host stay. Detection:
[packages/local/src/redact/](../packages/local/src/redact/index.ts),
ported from `pi-redact` in my-pi.

- Provider token formats (GitHub, GitLab, Slack, npm, AWS, Stripe,
  OpenAI and Anthropic, Google, JWT and others; the list is
  `secret_patterns` in `patterns.ts`).
- Credential fields in JSON, env and config files and `key=value` log
  lines whose name ends in password, secret, token, API key, access
  key or private key. Code that names a value (`token = lexemes[i]`,
  `${VAR}`, `$(cmd)`) is left alone.
- `Authorization` headers, URLs with a password, private-key blocks.
- The keys stored in `auth.json` and `talk.json`, raw and as JSON,
  percent, base64 and base64url encodings. Read at each tool result.

Applied in
[packages/model/src/tool-dispatch.ts](../packages/model/src/tool-dispatch.ts)
(`run_call`): file, list, codemode and shell output is masked before
it is cut to size or stored in the context sidecar, then the whole
result again, which covers every other tool. Commands and their output
shown on your screen are not masked.

A `write_file`, or an `edit_file` adding markers its old text did not
have, is refused while masking is on: it would replace real values
with markers.

The count is in `/usage` and on `#/usage` in the browser twin, for
this session since it was opened (see usage). Unlabelled random
strings and unknown password formats are not masked: this is a safety
net, not a sandbox.
