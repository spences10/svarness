---
name: verify-release
# prettier-ignore
description: Use when verifying published npm tarballs, release tags, provenance or CycloneDX inventories for svarness.
---

# Verify what shipped

1. Start with the authorised release run, exact SHA and approved
   package list. Retrieve its original archives, plan, reports and
   replay lockfiles. For an inventory-only rehearsal use the
   [inventory workflow](../../../.github/workflows/inventory.yml).
   Never substitute the latest build for release evidence.
2. Follow
   [archive verification](../../../security/inventory.md#verify-a-published-archive)
   for each version. Compare registry integrity, downloaded bytes,
   approved plan and report. Check the package tag resolves to the
   reviewed commit. If asked to create missing tags after publication,
   use annotated tags at that exact SHA, never a later HEAD. Check
   local and remote tags first; do not move conflicting tags.
3. Follow
   [provenance verification](../../../docs/releases.md#verify-provenance-after-approval).
   Verify registry signatures and the attested subject, repository,
   workflow and source commit. Record missing attestations as
   unverified. Matching integrity is not publisher provenance.
4. Compare a clean install with the recorded dependency resolution on
   the named platform. Distinguish installed dependencies, bundled
   code, build tools, generated helpers and native files. Review
   licence and notice flags. For older releases consult the
   [historical notes](../../../security/inventory.md#historical-reports);
   document any instrumentation and require an archive match.
5. To record verified inventories, use the
   [recorder](../../../apps/site/record-inventory.ts) as described in
   [the guide](../../../security/inventory.md#record-a-report-after-publication).
   Retain the versioned JSON, not tarballs or private registry data.
   Test rejection of mismatches. Check the
   [site](../ui-check/SKILL.md) downloads against the files locally,
   then [verify live](../site-deploy/SKILL.md) after deployment.
   Record evidence and outstanding exceptions per package.
