---
name: subagent-prs
# prettier-ignore
description: Use when handing issues to subagents or preparing a pull request for svarness, so branches, PRs, rebases and reports follow the agreed workflow.
---

# Subagent work and pull requests

The coordinating session plans, briefs and reviews; subagents do the
work. The user reviews and merges on GitHub, then says so.

## Briefing a subagent

- One issue or one tightly related pair per subagent, in its own
  worktree, on `fix/<issue>-<slug>` or `feat/<issue>-<slug>` from
  `main`. Name the other agents' areas so it stays out of them.
- Point it at the issue (`gh issue view N`) and the files; say what is
  already ruled out. Use `model: "sonnet"` unless the task needs deep
  reasoning (security, credentials).
- Tell it to: run `pnpm install` first; follow
  `.agents/skills/commit-groups/SKILL.md`; add tests; pass
  `pnpm run check`, `pnpm run test` and `pnpm run build`; push and
  verify with `git log origin/<branch> -1`; open the PR with "Fixes
  #N"; write the PR body to a uniquely named file, never `pr.md`;
  never merge.

## Reviewing

- Read the diff yourself before calling a PR ready. Lead with a
  recommendation (merge, or the one thing to change), then file:line
  facts.
- Things that need a human in a terminal or browser go on one tracking
  issue to check in a batch.
- Say whether docs (`docs/*.md`) and the demo
  (`apps/terminal/src/demo.ts`) cover the change.

## Merge order and rebases

- Propose an order that avoids conflicts: test fixes first, wide
  mechanical changes (renames) last.
- A PR that conflicts after another merges goes back to its own
  subagent to rebase and force-push with `--force-with-lease`. For a
  large mechanical rename, redo it on top of `main` rather than
  resolving hunks.
- If the user has the branch checked out locally, add commits on top;
  do not force-push.
- Flaky tests are reported with the test name and whether they fail on
  `main` too, then logged as an issue; never hidden by retries alone.
