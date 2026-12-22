# Security & Trust

svarness runs on your workstation. It can read and edit files, run
commands and send code to the model provider you choose. Here’s what
to check before using it with a private repository.

[Report a vulnerability privately](https://github.com/svarness/svarness/security/advisories/new)

## What leaves my machine?

A model request can include project instructions, conversation history
and tool results. For example, after a model asks to read a file, the
next request can include its contents. Masking a secret in an activity
log does not remove it from that request.

The [data-flow inventory](data-flows.md) covers the Git and SQLite
Explorer tools and includes an offline example that shows how a file
reaches the next request. Review extensions, external tool servers and
hosted sandboxes separately. They can send data to services other than
your model provider.

## What can the agent access?

Local tools and extensions can use your operating system permissions,
including access to files outside the repository. Declining workspace
trust prevents project extensions from loading. It does not isolate
shell commands or exclude project instructions from the model’s
context.

See the [threat model](threat-model.md) and
[workspace trust guide](../docs/trust.md) before opening an unfamiliar
project.

## What stays on disk?

The CLI stores credentials, settings and session history locally. File
permissions are not encryption. Removing the CLI does not delete your
profile. The [local data guide](local-data.md) covers storage
locations, expiry, logout and removal. Check provider retention and
workstation backups separately.

The local observability dashboard is separate from the
[hosted website and extension catalogue](../apps/site/README.md#deploy).
You can [export activity](activity.md) without copying prompts or tool
output into the [sample format](examples/activity-export.jsonl).
Records can expire or be changed locally. They do not prove who took
an action or provide a tamper-resistant audit log.

## Can my team enforce a policy?

Selecting a default provider does not restrict users to it. The
[optional policy example](pilot.md#optional-decision-record) records a
model’s request to run a command, not commands typed directly into the
shell. Use device, identity and network controls for mandatory
restrictions.

Start the [workstation pilot](pilot.md) with a pinned CLI version, one
approved provider and no extensions. Check the active settings before
adding an extension or connecting another service.

## How do I verify a release?

svarness is [MIT licensed](../LICENSE). The maintainer reviews package
versions before publishing. Your team chooses which CLI and extension
versions to install. See the
[release and recovery procedure](../docs/releases.md).

[Download release inventories](inventory.md) for the CLI and official
extensions. Each CycloneDX software bill of materials (SBOM) lists
versions, declared licences and detected native binaries. Check the
package, platform and npm archive integrity before relying on it.
Matching version numbers alone do not establish that the files match.
A matching checksum does not prove who built a package or that all
required notices are present.

## How do I report a vulnerability?

Sign in to GitHub and
[submit a private report](https://github.com/svarness/svarness/security/advisories/new).
The maintainer monitors private reports. The latest stable release of
the CLI and each official extension is supported for security fixes.
There is no guaranteed response or fix time. See the
[security policy](https://github.com/svarness/svarness/security/policy)
for what to include.

See [incident response](response.md) for how reports are handled. For
non-sensitive questions, use
[public support](https://github.com/svarness/.github/blob/main/SUPPORT.md).

## What has been verified?

Last reviewed: 2026-12-22. This is maintainer evidence, not a SOC 2
report or independent approval.

For
[svarness 0.22.0](https://github.com/svarness/svarness/releases/tag/svarness%400.22.0),
we verified the npm registry signatures for all four packages below.
Each published tarball matched its release archive and
[Linux x64 inventory](inventory.md) by SHA-512. All four Git tags
point to
[commit f2e58fdb](https://github.com/svarness/svarness/commit/f2e58fdba10004a4f18e13e49f9eaa9edb0986b0).

- [CLI 0.22.0](https://www.npmjs.com/package/svarness/v/0.22.0) and
  [Collaboration 0.4.4](https://www.npmjs.com/package/@svarness/collaboration/v/0.4.4):
  npm provenance verified against the published bytes, repository,
  commit and
  [staging workflow run](https://github.com/svarness/svarness/actions/runs/51177627409).
- [Git 0.1.0](https://www.npmjs.com/package/@svarness/git/v/0.1.0) and
  [SQLite Explorer 0.1.0](https://www.npmjs.com/package/@svarness/sqlite-explorer/v/0.1.0):
  the first releases were staged locally. Their bytes matched the
  [rehearsal archives](https://github.com/svarness/svarness/actions/runs/51176215110),
  but npm lists no provenance attestations. Build provenance is
  unverified.

The recorded install lockfiles reproduced the inventory’s installed
components on Linux x64. Licence and notice flags are for manual
review, not licence clearance.

The earlier runtime baseline is
[405f0c92](https://github.com/svarness/svarness/tree/405f0c92e0d930d4b49d3cf27bd69c45b6599964)
(CLI manifest `0.21.0`). The [workstation rehearsal](pilot.md) used
local builds of `0.20.0` and `0.21.0` on Linux with a simulated
provider. Those tests do not certify a published npm archive.

Use the
[review files](https://github.com/svarness/svarness/tree/main/security)
for the examples and inventory script. Record the checkout’s
`git rev-parse HEAD` separately from the application under test.

## Independent pilot record

Use a fresh workstation and synthetic project. An independent reviewer
should record the review date, OS and architecture, Node and npm
versions, CLI version and integrity, provider setup and extensions.
For each step below record pass, fail or not verified, a sanitised
evidence reference and any blocker. Separate product defects from
customer configuration decisions. Repeat failed steps before sign-off.

1. [Match the package bytes](inventory.md) and review the resolved
   dependencies, binary files, licences and provenance.
2. [Install the pinned CLI](pilot.md), check the active profile and
   confirm the provider and loaded extensions. Compare network and
   [storage observations](local-data.md) with the
   [inventory](data-flows.md).
3. [Export a synthetic success and failure](activity.md), reconcile
   the events and check that sensitive fields are absent.
4. [Roll back and remove the pilot](pilot.md#roll-back-and-remove).
   Check for residual data and revoke the test account separately.

[Track the independent pilot](https://github.com/svarness/svarness/issues/882).
Keep account details, raw traces and recovery material private.

## Refresh at release

The release maintainer updates this index with the reviewed commit,
package versions, review date and matching inventory links. Rerun the
probes for changed behaviour, verify links while signed out, and
record unverified items explicitly. Send reviewers a permalink to the
reviewed revision rather than a moving branch.
