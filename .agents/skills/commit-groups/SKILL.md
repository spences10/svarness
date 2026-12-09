---
name: commit-groups
# prettier-ignore
description: Use when asked to commit svarness work, to split it into logical commits with a formatted tree and a changeset, without pushing.
---

# Commits in logical groups

Commit only when the user says so. On `main` the user pushes; do not
push unless asked. Subagent PR branches are pushed (`subagent-prs`).
Never rewrite pushed history or touch a stash you did not make.

## Before each commit

- Run `pnpm run format`. If formatting changes files after a commit,
  make a new commit; amend only when the user asks.
- A user-visible change to the `svarness` package gets a changeset in
  `.changeset/`, committed with the change it describes. Summary about
  fifteen words, user-facing, lowest fitting bump (patch unless it is
  a new feature).

## Grouping

- Group by change, not by folder: one feature, one rename, one fix
  each. Messages follow `git log` style: plain sentences, no prefixes.
- A file with hunks for two changes can be staged one change at a
  time.

## Traps

- What is already staged goes in. Look at the staged diff before every
  commit; a subagent's `git mv` rides along.
- `.claude/` holds subagent worktrees. Never add it.
- New files are not in `git diff --stat`; count them when reporting.

Finish with a clean tree and report hashes and subjects.
