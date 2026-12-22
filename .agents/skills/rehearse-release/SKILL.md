---
name: rehearse-release
# prettier-ignore
description: Use when running or verifying a svarness npm release dry run without staging or publishing.
---

# Rehearse the reviewed versions

1. Identify the release PR, its merge SHA and the current remote
   `main`. Check that the intended versions are present. Compare
   `pnpm exec changeset publish-plan --output PLAN.json` with the
   manifests on that revision. Put generated files outside the tree.
2. For a local rehearsal follow
   [Rehearse npm staging](../../../docs/releases.md#rehearse-npm-staging).
   Apply prospective bumps only in a disposable checkout. Never use
   `pnpm run release` for a rehearsal: it publishes directly.
3. For a requested GitHub dry run, inspect the
   [workflow](../../../.github/workflows/stage.yml) on the target ref.
   For the merged release, run from the repository root:

   ```sh
   gh workflow run stage.yml --ref main -f stage=false
   ```

   Save the run URL. Check the event, branch, actual SHA and attempt.
   If dispatch times out, look for the run before retrying. Verify
   `prepare` passed and live staging was skipped.

4. Download that run’s artefact to a fresh private directory. Compare
   the ZIP digest with GitHub’s recorded digest when available.
   Compare `stage-plan.json` with the expected set and tags. A
   successful empty plan verifies dispatch only, not any packages.
5. For each tarball check package name, version, access, repository,
   entry points, changelog, included files and resolved dependencies.
   Recompute SHA-512 and match the plan, CycloneDX report and install
   lockfile. Verify the report revision and working-tree flag. See
   [staging checks](../../../tools/checks/staging.ts) and
   [inventory](../../../security/inventory.md).

Report the run, SHA, exact verified packages, exceptions and whether
anything was staged. Stop here. A rehearsal does not verify OIDC or
provenance and does not authorise
[live staging](../stage-release/SKILL.md).
