# Security review for svarness

Review the local CLI without extensions first. Adding an extension, an
external tool server or a hosted sandbox changes which systems can see
code or run commands. This is maintainer evidence, not a SOC 2 report
or an independent approval.

Last reviewed: 2026-12-22. Use the revision containing
[this guide](./) for the examples and inventory script. Record its
`git rev-parse HEAD` separately from the application under test. The
runtime baseline is
[405f0c92](https://github.com/svarness/svarness/tree/405f0c92e0d930d4b49d3cf27bd69c45b6599964)
(CLI manifest `0.21.0`). The [workstation rehearsal](pilot.md) used
local builds of `0.20.0` and `0.21.0` on Linux with a simulated
provider. No released npm archive is certified by those tests.

## Reviewer questions

| Question                                              | Evidence and limits                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where does it run?                                    | The CLI runs on the workstation. The [pilot](pilot.md) checks the effective model, extensions, upgrade and rollback. The [hosted site and extension catalogue](../apps/site/README.md#deploy) are separate from the local dashboard.                              |
| Can it act on files outside a repository?             | Yes. Tools and extensions can use the operating system permissions of the user. Project trust is not process isolation. See the [threat model](threat-model.md).                                                                                                  |
| What leaves the machine?                              | [Request inventory and offline probe](data-flows.md). A model request can include project instructions, conversation content and tool results. Approval of a model provider does not approve other endpoints, extension traffic or commands.                      |
| Who controls retention?                               | The operator controls [local settings, credentials, history and removal](local-data.md). File modes are not encryption. The customer must check provider terms, backups and device controls independently.                                                        |
| Can administrators enforce a provider or tool policy? | Selecting a default is not enforcement. The [optional decision example](pilot.md#optional-decision-record) covers model tool calls, not direct shell input. Use device, identity and network controls for mandatory restrictions.                                 |
| Can activity be audited?                              | [Masking evidence and opt-in export](activity.md) include a reproducible [sample](examples/activity-export.jsonl). Records can expire or be changed locally. The example does not establish user identity or tamper resistance.                                   |
| How are updates reviewed?                             | [Release access, review and recovery](../docs/releases.md). The maintainer reviews versions before publishing. Customers choose the installed version and separately review extensions.                                                                           |
| What licences and binaries ship?                      | [MIT licence](../LICENSE). Generate the [per-package CycloneDX and licence inventory](inventory.md) and check it against the actual archive. Registry provenance and notice completeness are not established by a successful local build.                         |
| How do we report a problem?                           | [Private vulnerability reporting](https://github.com/svarness/svarness/security/advisories/new), [response procedure](response.md) and [public support](https://github.com/svarness/.github/blob/main/SUPPORT.md). No contractual response time is asserted here. |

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

The independent pilot is
[open](https://github.com/svarness/svarness/issues/882). Keep account
details, raw traces and recovery material private.

## Refresh at release

The release maintainer updates this index with the reviewed commit,
package versions, review date and matching inventory links. Rerun the
probes for changed behaviour, verify links while signed out, and
record unverified items explicitly. Send reviewers a permalink to the
reviewed revision rather than a moving branch.
