# Security reports and dependency review

## Report privately

For the CLI, official extensions, dashboard, website or release
process, sign in to GitHub to
[report privately](https://github.com/svarness/svarness/security/advisories/new).
Keep follow-up there, not in a public issue, pull request or update
dashboard.

Include the component, version or commit, environment, required
settings, expected and observed behaviour, impact and a minimal
synthetic example. Omit secrets, personal data, private code and
session databases. Revoke exposed credentials at the provider. For a
third-party extension, use its maintainer’s security policy and report
any host impact here separately.

The maintainer monitors the private reports. See the
[security policy](https://github.com/svarness/.github/blob/main/SECURITY.md#supported-versions-and-follow-up)
for supported versions and response expectations.

## What the existing checks cover

[Dependabot alerts](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-alerts)
flag known advisories against GitHub’s default-branch dependency
graph. [Renovate](../renovate.json) handles update pull requests and
the
[Dependency Dashboard #4](https://github.com/svarness/svarness/issues/4).
Dependabot security update PRs are off. Neither a green build nor an
empty alert list proves that every shipped dependency was checked.

Release maintainer: review
[private alerts](https://github.com/svarness/svarness/security/dependabot)
when notified and check the list directly during release review. Check
[notification preferences](https://github.com/settings/notifications)
and repository watch settings separately. Enabling alerts does not
verify delivery. Keep alert details and dispositions private.

### Coverage check

On 2026-12-22, we compared GitHub’s dependency graph export with
[1488c4bb](https://github.com/svarness/svarness/tree/1488c4bb30a2a4a03c4a93aa065907dfddd74a62).
To repeat from the default branch, run
`gh api repos/svarness/svarness/dependency-graph/sbom`. Compare the
URL-decoded package identifiers in
`.sbom.packages[].externalRefs[].referenceLocator` with these inputs:

- _Workspace:_ All 508 npm package and version pairs in the second
  [lockfile](../pnpm-lock.yaml) document appeared in the graph. This
  includes transitive dependencies. Match the exact versions, not
  unresolved `catalog:` entries. The dashboard also listed all eight
  official extension manifests.
- _Build tools:_ The first lockfile document’s pnpm package and 16
  platform packages were absent, as was the separate Node runtime
  entry. Check the versions actually used against
  [pnpm advisories](https://github.com/pnpm/pnpm/security/advisories)
  and
  [Node security releases](https://nodejs.org/en/blog/vulnerability).
- _Actions:_ All five distinct action names and major versions used by
  [CI](../.github/workflows/ci.yml) and the
  [inventory workflow](../.github/workflows/inventory.yml) appeared.
  Resolve tags to the commits in the run logs. Check the Playwright
  container separately; it is not a workflow action.
- _Installed packages:_ The
  [Linux x64 candidate inventory](https://github.com/svarness/svarness/actions/runs/51078285383)
  used the same workspace lockfile but contained 19 installed package
  and version pairs absent from the graph. These are coverage
  differences, not findings. Compare the `installed` and `bundled`
  entries in each [inventory](inventory.md) against advisory ranges
  for the actual archive and platform. The
  [extension job](../tools/checks/extension/ci.ts) also resolves its
  own installation outside the frozen workspace tree.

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

These steps describe how to handle a report, not a response deadline.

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
