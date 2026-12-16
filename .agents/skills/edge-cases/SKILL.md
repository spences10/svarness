---
name: edge-cases
# prettier-ignore
description: Use when proposing, adding or reviewing special cases in svarness behaviour, UI, code or tests, including pushback on a simpler request.
---

# Justify the exception

Start with the simplest behaviour that meets the request. Before
arguing for an exception or adding one, give the user a one-line
receipt in the plan, review or reply:

> When [user action], [what goes wrong for them] — [source].

- Cite the user's report, a specific issue or trace, or a reproduction
  through a supported workflow. A failing test for an invented input
  doesn't show that a user can reach it.
- Show that the situation causes the problem, not just that the
  situation occurs.
- Without a receipt, leave the exception out of the proposal, code and
  tests. Don't ask the user to rule out imagined scenarios.
- With a receipt, check whether the ordinary path can handle it first.
  If extra handling is necessary, verify the user-visible outcome.
  Reuse existing coverage where it already proves that outcome.
