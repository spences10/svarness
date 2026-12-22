---
name: prepare-release
# prettier-ignore
description: Use when preparing a svarness version bump PR from pending Changesets or undoing an accidental local version bump.
---

# Prepare a release, not a publication

1. Check `git status -sb`, staged and unstaged diffs, the intended
   base and any open release PR. Preserve other work. Use a clean
   branch from up-to-date `main` or an isolated checkout.
2. Compare `pnpm exec changeset status` with
   `pnpm exec changeset publish-plan`. The first previews bumps; the
   second uses versions already in manifests. An empty publish plan
   before applying changesets is not a failed release.
3. For a requested version PR, run `pnpm run version` on that branch.
   Check the [root scripts](../../../package.json) and
   [release guide](../../../docs/releases.md#apply-versions-and-review).
   Review each manifest, changelog heading and consumed changeset.
   Explain any dependency, lockfile or unrelated formatting changes.
4. Recheck the plan against npm and the diff. List exact
   `name@version` values and dist-tags. Packages release
   independently; do not assume the CLI or every extension changed.
5. Follow [commit-groups](../commit-groups/SKILL.md) and
   [subagent-prs](../subagent-prs/SKILL.md). Keep generated release
   changes together. Include the exact selection in the PR for review.
   A version PR does not stage or publish. After merge, use
   [rehearse-release](../rehearse-release/SKILL.md).

## Accidental version bump

Check active release processes, HEAD, reflog, tags, staged files and
registry versions first. Distinguish local edits from commits, npm
stages and published versions. For a requested local undo, back up the
release-only diff outside the checkout. Restore only confirmed
generated changes, including removed changesets. Preserve unrelated
hunks and staging. Verify the original changeset plan, working diff
and registry state. A Git restore cannot undo a publication.
