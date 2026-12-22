# Security reports and dependency review

## Report privately

Use the
[organisation’s security policy](https://github.com/svarness/.github/blob/main/SECURITY.md)
for the CLI, official extensions, dashboard, website or release
process. Sign in to GitHub to
[report privately](https://github.com/svarness/svarness/security/advisories/new).
Keep follow-up there, not in a public issue, pull request or update
dashboard.

Include the component, version or commit, environment, required
settings, expected and observed behaviour, impact and a minimal
synthetic example. Omit secrets, personal data, private code and
session databases. Revoke exposed credentials at the provider. For a
third-party extension, use its maintainer’s security policy and report
any host impact here separately.

The
[policy reviewed](https://github.com/svarness/.github/blob/c76c85104ecf4394586a196a60c3d70ad4b510b2/SECURITY.md)
does not specify supported releases or response times. The repository
owner needs to confirm privately who monitors reports and receives
notifications, and agree on version support and response expectations
before publishing commitments. A form alone does not verify delivery.

## What the existing checks cover

Reviewed
[405f0c9](https://github.com/svarness/svarness/tree/405f0c92e0d930d4b49d3cf27bd69c45b6599964)
on 2026-12-22. Both
[CI jobs](https://github.com/svarness/svarness/actions/runs/51064250901)
passed. [Renovate](../renovate.json) tracks updates on the existing
[Dependency Dashboard #4](https://github.com/svarness/svarness/issues/4).
The dashboard is mutable; the snapshot reviewed was updated at 09:10
UTC.

- CLI and build: all 63 [catalogue](../pnpm-workspace.yaml) names
  appeared on the dashboard. [CI](../.github/workflows/ci.yml)
  installs the frozen lockfile without extension source, builds the
  CLI and smoke-tests a fresh npm install of the tarball.
- Extensions: all eight extension manifests appeared. The separate
  [extension job](../tools/checks/extension/ci.ts) installs each
  against the packed CLI with `--include=dev --no-audit`, then checks
  the API, builds and tests. That install is not the workspace lock
  resolution.
- GitHub Actions: the dashboard listed the action references used by
  both jobs in `ci.yml`. Renovate groups action updates. The version
  tags in the workflow are not evidence of the exact commits run.

Neither dashboard entries nor passing CI demonstrate advisory
coverage. There is no explicit advisory check in this workflow. Do not
rely on an automated notice.

For the repository owner to verify privately:

1. Compare the
   [dependency graph](https://github.com/svarness/svarness/network/dependencies)
   with both lockfile documents, the extension manifests and workflow
   references. Check for transitive packages, not just direct entries.
2. Confirm which ecosystems and inputs receive advisory checks, who
   receives notifications and whether delivery is verified. Record
   missing inputs or unconfirmed delivery as gaps, not a clean result.
3. Decide who reviews notices between releases, how often and whether
   to change automation. Use the manual review below for uncovered
   inputs.

## Review a dependency notice

For a release review or an upstream notice, the maintainer handling
the review can use this manual procedure even without an alert:

1. Compare the
   [GitHub Advisory Database](https://github.com/advisories) and
   upstream security notices by ecosystem, package or action name and
   affected range against the exact versions below. Record the date,
   sources, revision, artefacts and any missing evidence privately.
   - Read both YAML documents in [pnpm-lock.yaml](../pnpm-lock.yaml):
     the package manager, then the workspace. Include transitive,
     optional and development dependencies, aliases and overrides.
   - Check the [release inventory](inventory.md) for each CLI and
     extension tarball separately. Compare bundled inputs and
     installed versions on the affected platform. A fresh install can
     resolve a different tree from an existing installation. The
     [CLI build](../apps/terminal/build.ts) bundles code that a
     production-only dependency list can miss.
   - For each workflow, compare `uses` references with resolved
     commits in the relevant run logs. For build or action exposure,
     identify runs, permissions, credentials and artefacts in scope
     even if the dependency does not ship.
2. [Route sensitive findings privately](#report-privately). Notify the
   affected package maintainer privately and record who acknowledged
   it. Trace the input to each release, including the first and last
   known affected versions, configuration needed, reachability and
   potential impact. Distinguish affected, unaffected with evidence,
   and still unknown.
3. The affected maintainer proposes an update, rebuild or mitigation.
   For a deferral, the reviewer records the risk, reason, mitigation,
   scope and next review date or trigger in the private case. Record
   the release owner’s decision rather than assuming acceptance.
   Revisit when the date arrives or the evidence changes.
4. Recheck the same inputs against the notice after the fix. For a
   shipped change, verify the replacement as below. Record the result
   and evidence privately; a merged update alone does not close a
   case.

## Respond to an incident

This is a proposed division of responsibilities, not a support
commitment.

1. The maintainer handling the private report acknowledges receipt,
   assesses urgency and records the impact and evidence above.
   Coordinate fixes and disclosure privately with the affected
   extension or upstream maintainer, sharing only the relevant
   details. Suspected compromise calls for containment before waiting
   for a complete version range.
2. The release owner pauses affected publishing or deployment,
   preserves relevant logs, hashes and timestamps privately, and
   identifies the last trusted release. Check for unexpected changes
   to access, source, tags, workflows, artefacts and published
   versions. The authorised publisher decides whether to deprecate
   affected versions or redirect a release tag. Warn affected users
   about unsafe versions and safe alternatives; changing a tag does
   not repair existing installations.
3. Account owners revoke suspect sessions and tokens, rotate exposed
   credentials from a trusted device and review access before
   resuming. Users rotate their own exposed provider keys. See
   [release access recovery](../docs/releases.md#recover-release-access).
4. Rebuild from reviewed source in a trusted environment. Repeat the
   relevant CI,
   [pack and smoke checks](../docs/releases.md#check-the-cli) and
   extension tests. The release owner reviews the
   [publish plan](../docs/releases.md#check-the-release) and decides
   when to resume. Verify the actual replacement version, tarball
   integrity, installed and bundled inputs and regression result.
   Verify any affected deployment separately.
5. The repository owner coordinates disclosure with the reporter and
   affected maintainers. Publish a sanitised advisory with impact,
   affected and verified fixed versions, workarounds and user recovery
   steps. Update the private report with the outcome and remaining
   risk. Reopen if verification fails or the affected range changes.

## Tabletop outcome

At the revision above, an offline synthetic notice for
`fixture-reader` `1.0.0` matched the enabled extension fixture
`2.0.0`, not the CLI control. A simulated private inbox received one
maintainer notification. The check rejected a `2.0.1` fixture still
bundling the old input and accepted the replacement only after its
SHA-512 digest and bundled `1.0.1` matched expectations. The simulated
case closed. This tested in-memory fixtures, not live delivery, a
published fix or an advisory service. No report or advisory was
submitted.
