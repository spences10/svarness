---
name: edge-cases
# prettier-ignore
description: Use when proposing, adding or reviewing any restriction or special case in svarness behaviour, UI, code or tests.
---

# Justify the exception

Start with the simplest behaviour that meets the request. Apply this
check to every special case or proposed restriction, including
approval prompts, path filters, timeouts and size caps. Before
proposing or adding one, give the user a one-line receipt:

> When [user action], [what goes wrong for them] — [source].

- Cite the user's report, a specific issue or trace, or a reproduction
  through a supported workflow. A failing test for an invented input
  doesn't show that a user can reach it.
- Show that the situation causes the problem, not just that the
  situation occurs.
- Without a receipt, leave the exception out of the proposal, code and
  tests. Don't ask the user to rule out imagined scenarios.
- Evidence is not permission. For a built-in restriction, follow
  [harness-design](../harness-design/SKILL.md) and get explicit user
  agreement before changing behaviour.
- With a receipt, check whether the ordinary path can handle it first.
  If extra handling is necessary, verify the user-visible outcome.
  Reuse existing coverage where it already proves that outcome.
