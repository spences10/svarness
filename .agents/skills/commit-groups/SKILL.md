---
name: commit-groups
# prettier-ignore
description: Use when asked to commit svarness work, to split it into logical commits with a formatted tree and a changeset, without pushing.
---

# Commits in logical groups

Commit only when asked. On `main`, leave the push to the user unless
asked to push. For delegated work, see
[subagent-prs](../subagent-prs/SKILL.md). Never rewrite pushed history
or touch a stash you did not make.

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
- Keep unrelated work out of the commit, including other agents'
  edits.

Report commit hashes and subjects.
