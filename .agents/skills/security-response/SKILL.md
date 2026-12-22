---
name: security-response
# prettier-ignore
description: Use when reviewing svarness dependency alert coverage, private vulnerability reporting or incident response.
---

# Verify detection and follow-up

- Use the
  [private reporting procedure](../../../security/response.md#report-privately)
  for sensitive findings. Verify the effective GitHub policy,
  reporting route and maintainer-confirmed support scope. Do not
  invent response times. Use a fictional report for a rehearsal, not a
  live advisory.
- Separate Dependabot alerts, automated fixes and Renovate update PRs.
  Inspect the
  [existing dashboard](https://github.com/svarness/svarness/issues/4)
  and [configuration](../../../renovate.json). Verify the intended
  account’s alert channels and repository security subscription
  separately. Reopen settings after an authorised change. A saved
  preference does not demonstrate message delivery.
- Repeat the
  [coverage comparison](../../../security/response.md#coverage-check)
  at the current SHA. Compare resolved packages from both lockfile
  documents, extension manifests, action references, container images
  and the [release inventory](../../../security/inventory.md). Record
  missing inputs and manual checks. A coverage difference is not a
  vulnerability, and an empty alert list is not proof of coverage.
- Follow
  [triage](../../../security/response.md#review-a-dependency-notice)
  and
  [incident response](../../../security/response.md#respond-to-an-incident).
  Keep impact, affected versions, decision owner and any exception
  with its review date in the private case. Verify the replacement
  bytes, regression outcome and deployment before closing. Public
  updates should contain only the sanitised result and safe links.
