---
title: Coding rules
description:
  Rules in the guardrails policy files that stop a command or file
  change and tell the model why, and how to add one.
---

# Coding rules

A coding rule stops a command or file change the model makes. The
model is told what was blocked, the rule, its file and its reason,
that the rule is yours, and not to edit the policy files to get around
it: it tells you what was blocked and asks how to go on
([packages/core/src/command-run.ts](../packages/core/src/command-run.ts),
`rule_advice`). Nothing waits for you: a blocked call is not a review.
It shows in the transcript as "Blocked by a rule", with the rule and
its file, in the terminal and the browser twin.

Rules live in `rules` in the guardrails policy files (see guardrails):
`$XDG_CONFIG_HOME/svarness/guardrails.json` (`~/.config/...` when
unset) for every project, and `.svarness/guardrails.json` in the
workspace for one project. `/guardrails` lists the rules in effect and
the file each comes from. Changes apply on the next tool call.

```json
{
	"rules": [
		{
			"name": "use-pnpm",
			"target": "command",
			"pattern": "(^|[;&|]\\s*)(npm|npx)\\b",
			"reason": "This project uses pnpm: pnpm install, pnpm run, pnpm dlx."
		},
		{
			"name": "no-effect",
			"target": "content",
			"files": "\\.svelte(\\.ts|\\.js)?$",
			"pattern": "\\$effect\\s*[(.]",
			"reason": "Use $derived for computed state, event handlers for user actions, or attachments for element setup."
		},
		{
			"name": "no-todo-files",
			"target": "path",
			"pattern": "(^|/)TODOS?\\.md$",
			"reason": "Track work in the issue tracker, not a TODO file."
		}
	]
}
```

Fields, all required except `files`:

| Field     | Value                                                                |
| --------- | -------------------------------------------------------------------- |
| `name`    | Shown to the model and in `/guardrails`                              |
| `target`  | `command`, `path` or `content`; it decides the tools the rule covers |
| `pattern` | A JavaScript regular expression (JSON strings double each backslash) |
| `files`   | `content` rules only: a regular expression the file path must match  |
| `reason`  | What the model is told, so say what to do instead                    |

Targets:

- `command`: the whole `run_command` line. Matched before any review,
  so a blocked command never reaches the review panel.
- `path`: the path `edit_file` or `write_file` writes, relative to the
  workspace inside it, absolute outside it.
- `content`: the text an `edit_file` or `write_file` adds. The change
  is blocked when the pattern matches more often in the new file than
  in the old one, so a match already in the file does not block an
  unrelated edit, and removing one is allowed.

Rules from every file add up: the user file and the project file can
only add rules, never remove one (a project file is add-only). A rule
that is not valid (an unknown field, a pattern that does not compile)
stops the model's tools with the file and line, like any other policy
error.

Patterns are text matching, not parsing: a `content` rule can match a
comment or a string, and a `command` rule sees the command line, not
what a script it runs does. The file tools and `run_command` are
checked; a command can still write a file a `content` rule would
block.

## Adding a rule by asking

The rules are yours: svarness creates or changes the policy files only
when you ask, for example "stop using npm here". The model adds the
rule to the project file (or the user file, if you want it everywhere)
with `edit_file` or `write_file`. Every write to either file waits in
the review panel in every edit mode, auto included, so the review is
where you confirm the exact change. A shell command that names a
policy file is reviewed the same way (see guardrails).

Source: matching in
[packages/local/src/rules.ts](../packages/local/src/rules.ts), the
check before a command in
[packages/core/src/command-run.ts](../packages/core/src/command-run.ts)
and before a change in
[packages/core/src/change-run.ts](../packages/core/src/change-run.ts).
Ported from `pi-coding-preferences` and `pi-svelte-guardrails` in
my-pi.
