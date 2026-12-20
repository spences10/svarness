---
name: subagent-prs
# prettier-ignore
description: Use when delegating svarness issues to subagents or preparing, reviewing or rebasing pull requests.
---

# Subagent work and pull requests

## Delegating an issue

- Give each worker the issue, relevant files, agreed scope and any
  decisions already made. Identify other workers' areas of ownership.
- For an isolated PR, start a worktree from the intended base commit.
  Svarness uses the current `HEAD`, not uncommitted changes. Use the
  branch name reported by `agent_spawn`.
- Ask the worker to run `pnpm install`, follow the
  [repository checks](../../../AGENTS.md#checks) and commit with
  [commit-groups](../commit-groups/SKILL.md).
- Leave publication to svarness. Check the reported outcome before
  referring to a PR: the branch may have been kept locally instead.
  See [Landing a branch](../../../docs/agents.md#landing-a-branch).

## Reviewing and rebasing

- Review the diff against the issue and verify the checks on the final
  revision. Link the issue with `Fixes #N` in the PR body.
- When PRs overlap, land focused fixes before broad mechanical
  renames. Coordinate rebases with the branch owner. If the user has
  the branch checked out, add commits on top rather than rewriting it.
