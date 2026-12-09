---
title: Guardrails (file access policy)
description:
  What the model may read and write, the policy files that set the
  secrets denylist and outside-workspace review, and masking secrets
  in tool output.
---

# Guardrails

Matching:
[packages/local/src/guardrails.ts](../packages/local/src/guardrails.ts).
Policy files:
[packages/local/src/policy.ts](../packages/local/src/policy.ts).
Applied by
[packages/local/src/workspace-tools.ts](../packages/local/src/workspace-tools.ts).

1. Reads (`read`, `list`, codemode, views, the `file` widget): any
   path (workspace-relative, absolute or `~/…`) except the secrets
   denylist.
2. Writes inside the workspace follow the edit mode (auto or ask).
3. Writes outside the workspace are always reviewed, even in auto
   mode, unless the policy sets `review_outside` to false.
4. Denylisted paths are never read, listed or written. Listings hide
   them. A refused `read` or `list` tells the model the path is not
   readable by policy, without the entry that matched or any reason.

These rules cover the file tools only. Shell commands (`run_command`)
are not constrained by them: a command can read a denylisted file or
write anywhere. Commands follow the edit mode, or Shell review; see
shell. Masking (below) covers the output of every tool.

Checks:

- The denylist is matched on the path as named (after `~`, `.`, `..`)
  and on its real path after symlinks. Folders above the workspace
  count too, so launching inside `~/.ssh` exposes nothing.
- Hard-linked files are refused, except reads where the path and the
  real path both have a folder named in `hard_link_reads`
  (`node_modules` by default). Writes never go through a hard link.
- Files open by walking directory descriptors without following
  symlinks. A write is resolved once, reviewed on that path, then
  written by that path.
- Writes are compare-and-swap against the file the model last read.
- Filename checks are not secret scanning. Only let the model read
  files you are happy to send to the provider.

## Policy files

Three JSON files, merged in this order. `/guardrails` shows the policy
in effect and which file each entry came from.

| File    | Path                                                                     |
| ------- | ------------------------------------------------------------------------ |
| default | `guardrails.default.json`, shipped with svarness (next to `main.js`)     |
| user    | `$XDG_CONFIG_HOME/svarness/guardrails.json` (`~/.config/...` when unset) |
| project | `.svarness/guardrails.json` in the workspace                             |

The default file is
[packages/local/src/guardrails.default.json](../packages/local/src/guardrails.default.json);
it holds every default list. The user and project files are optional.
Every field is optional:

```json
{
	"deny": ["*.sqlite", "notes/private", "!.git"],
	"allow": [".env.local.example"],
	"review_outside": true,
	"hard_link_reads": ["node_modules"]
}
```

- `deny`: globs the file tools never read, list or write. Each is a
  glob for one path component (or several when it contains `/`; a
  leading `/` anchors at the root), case insensitive, no implicit
  suffix: `secrets` does not cover `secrets.ts`. `*` matches any
  characters except `/`, `?` one.
- `allow`: names never denied, whatever `deny` entry matches them,
  such as `.env.example`.
- `review_outside`: writes outside the workspace are reviewed in every
  edit mode. Default true. F2 → Approvals → Outside writes in Auto
  writes this user-policy value at once, with no review, because you
  chose it. A project that requires review locks the control.
- `hard_link_reads`: folder names where a file with several hard links
  may be read.
- `rules`: coding rules that stop a command or file change and give
  the model a reason; see rules.

In the user file an entry adds to the default list and `!entry`
removes one (`"!.git"` lets the model read `.git`); `review_outside`
replaces the default. The project file only adds: `deny` entries and
`rules`, and `review_outside` set to true. It has no `!entry`, `allow`
or `hard_link_reads`; any of those makes it not valid, with the file
and line, so loosening cannot be written there and a cloned repository
cannot widen what the model reads.

The files are read again when one changes, so an edit applies on the
next tool call. A file that is not valid JSON or does not match the
format stops the model's tools: each tool call fails with the file and
line, for example
`~/.config/svarness/guardrails.json:4: Invalid type`, and the terminal
shows it at startup. Nothing falls back to the defaults.

The policy is yours. svarness creates or changes the user and project
files only when you ask (a choice you make in F2 Approvals counts, and
is written without a review), and every model write to either one
waits in the review panel, whatever the edit mode and
`review_outside`, marked "Policy files change only when you ask". The
review is where you confirm the exact change. A shell command that
names `guardrails.json` or the `.svarness` folder is reviewed the same
way
([packages/local/src/command-policy.ts](../packages/local/src/command-policy.ts));
that is text matching, so a command that builds the path or runs a
script that writes the file is not seen.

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
- The keys stored in `auth.json`, `talk.json` and `sandboxes.json`,
  and the MCP tokens in `mcp-auth.json`, raw and as JSON, percent,
  base64 and base64url encodings. Read at each tool result.

Applied in
[packages/model/src/tool-dispatch.ts](../packages/model/src/tool-dispatch.ts)
(`run_call`): file, list, codemode and shell output is masked before
it is cut to size or stored in the context sidecar, then the whole
result again, which covers every other tool. Results of MCP tools a
codemode script calls are masked before the script sees them. Commands
and their output shown on your screen are not masked.

A `write_file`, or an `edit_file` adding markers its old text did not
have, is refused while masking is on: it would replace real values
with markers.

The count is in `/usage` and on `#/usage` in the browser twin, for
this session since it was opened (see usage). Unlabelled random
strings and unknown password formats are not masked: this is a safety
net, not a sandbox.
