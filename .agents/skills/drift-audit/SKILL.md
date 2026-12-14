---
name: drift-audit
# prettier-ignore
description: Use after a large feature or when asked to check svarness for drift, to find rules, limits, text and logic kept in more than one place, and report them before fixing.
---

# Finding drift

Look for facts or decisions maintained independently in several places
(`.agents/skills/one-source/SKILL.md`). Identical labels alone do not
establish a shared rule. Report first; fix what the user picks.

## What the checks already catch

`AGENTS.md` lists the checks and their scopes. The raw element check
covers terminal OpenTUI, not dashboard HTML. The dashboard has a
button key check. Both clients have a renderer-only check for
TypeScript. Look past these checks for equivalent logic under
different names and for conflicting values that come from separate
sources.

## What to look for

- **Comments admitting a copy:** "keep in step", "same as", "mirrors",
  "duplicated because".
- _Contracts, limits and decisions:_ compare callers with
  `packages/domain` and `packages/rules`. Trace a filter or report
  figure from its source to `apps/terminal` and `apps/web`. Check
  whether they recompute the same result, not whether the controls or
  words match.
- **What the model is told versus what the code does:** tool
  descriptions in `packages/model/src/tools/*.ts`, the system prompt
  in `packages/model/src/prompt.ts`, and capability text against the
  settings and policies that actually apply (for example, "always
  needs approval" when a setting can turn the review off).
- **Docs versus code:** `docs/*.md`, the README and the demo tour
  (`packages/app/src/demo/`) describing commands, keys, settings,
  defaults or lists that the code has changed. A list copied into a
  doc (denylist, allowlist, env patterns) instead of pointing to its
  file.
- **One thing defined under several names:** `inside` and `within`,
  `Json` and `JsonValue`. Read each, then merge (same rule) or rename
  (different things). Same-name copies are caught by the declarations
  check.
- **Bare limits:** numbers in components, tools or routes that should
  name a shared constant.
- **Two ways to do one thing:** two helpers, components or code paths
  for the same action (for example, two frame-wait helpers, two width
  calculations).
- **Pass-throughs:** a package re-exporting what its callers can
  import directly.
- **Checks being worked around:** entries in
  `tools/checks/size-baseline.json`,
  `tools/checks/drift-baseline.json`, `effect_exempt`,
  `tools/checks/drift-policy.ts` and the anti-slop overrides in
  `vite.config.ts`. Each entry is a debt to name, not a fix; an
  exemption whose reason no longer holds is a copy.

Search the whole tree yourself; a list from a previous audit is not
the current state.

## Report

Give `file:line` for each place. Rank conflicting answers to the same
question first, then copies that can drift, then naming. Say whether
merging removes lines or adds them, and which package owns the rule.
