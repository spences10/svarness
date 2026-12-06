---
name: drift-audit
# prettier-ignore
description: Use after a large feature or when asked to check svarness for drift, to find rules, limits, text and logic kept in more than one place, and report them before fixing.
---

# Finding drift

A rule, limit or piece of text should live in one place and be
imported or generated everywhere else. This finds the places where it
is not. Report first; fix what the user picks.

## What to look for

- **Comments admitting a copy:** "keep in step", "same as", "mirrors",
  "duplicated because".
- **Terminal and browser twin:** the same limit, label, key or
  behaviour written separately in `apps/terminal` and `apps/web` (for
  example, image size and type limits in `apps/web/src/client/` beside
  `packages/core/src/images.ts`).
- **What the model is told versus what the code does:** tool
  descriptions in `packages/model/src/*-tools.ts`, the system prompt
  in `packages/model/src/prompt.ts`, and capability text against the
  settings and policies that actually apply (for example, "always
  needs approval" when a setting can turn the review off).
- **Docs versus code:** `docs/*.md`, the README and the demo tour
  (`apps/terminal/src/demo/`) describing commands, keys, settings,
  defaults or lists that the code has changed. A list copied into a
  doc (denylist, allowlist, env patterns) instead of pointing to its
  file.
- **One name defined in several places:** read each, then merge (same
  rule) or rename (different things).
- **Bare limits:** numbers in components, tools or routes that should
  name a shared constant.
- **Two ways to do one thing:** two helpers, components or code paths
  for the same action (for example, two frame-wait helpers, two width
  calculations).
- **Pass-throughs:** a package re-exporting what its callers can
  import directly.
- **Checks being worked around:** growing entries in
  `tools/checks/size-baseline.json`, `effect_exempt` and the anti-slop
  overrides in `vite.config.ts`. Each entry is a debt to name, not a
  fix.

Search the whole tree yourself; a list from a previous audit is not
the current state.

## Report

file:line for each place. Rank copies that already differ first (they
are bugs), then ones that can drift, then naming. Say whether merging
removes lines or adds them, and which package should own the single
source.
