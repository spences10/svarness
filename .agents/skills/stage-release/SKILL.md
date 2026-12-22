---
name: stage-release
# prettier-ignore
description: Use when explicitly asked to stage named svarness npm packages for manual approval, inspect a stage or recover an interrupted staging run.
---

# Stage without publishing

Use the
[stage-only procedure](../../../docs/releases.md#stage-for-manual-approval).
Preparation, merging, rehearsing, staging and approving are separate
requests. If the requested step or package selection is unclear, ask.

1. Confirm the authorised release SHA is still remote `main`, required
   checks passed and the [dry run](../rehearse-release/SKILL.md)
   verified the exact selection. Check
   [trusted publisher settings](../release-access/SKILL.md) for each
   selected package. If a version is already staged or live, reconcile
   that result with the owner before retrying.
2. Only for explicitly authorised staging, pass the reviewed,
   space-separated `name@version` selection as one input:

   ```sh
   gh workflow run stage.yml --ref main -f stage=true -f "packages=$selection"
   ```

   Match the run to the SHA. Check every matrix job individually. A
   timeout is not proof of failure. Recheck GitHub and npm before
   retrying just the missing versions.

3. Download the artefact from the actual staging run. It repacks the
   packages; the earlier rehearsal is not the approval evidence.
   Compare the stage IDs, publishers, versions and dist-tags with
   `npm stage list` and `npm stage view STAGE_ID`. Download each stage
   in isolation and compare its bytes with this run’s SHA-512 and
   inventory. Report mismatches before approval.
4. Hand the verified selection to the maintainer for personal npm
   approval with 2FA. Never request an OTP in chat. Do not substitute
   `pnpm run release`, which bypasses staging. Report staged, failed,
   rejected and published states separately. Once the owner confirms
   publication, use [verify-release](../verify-release/SKILL.md).
