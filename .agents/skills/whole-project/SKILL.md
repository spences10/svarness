---
name: whole-project
# prettier-ignore
description: Use when planning or reviewing a change that spans svarness packages or affects multiple user-facing surfaces.
---

# Trace a change across svarness

Follow the affected behaviour from its owner to its callers.
`pnpm run check:boundaries <source-path>` lists static value imports.
For ownership decisions, see [one-source](../one-source/SKILL.md).

- The terminal uses `packages/ui` and `packages/presentation`. The
  dashboard uses HTML and its own controls. If both display the same
  data, check the result in each with
  [ui-check](../ui-check/SKILL.md).
- For a host command, key or setting, check the relevant `docs/` page
  and `apps/terminal/src/docs.test.ts`. Check whether the README,
  `packages/app/src/demo/` tour or `packages/model/src/prompt/` also
  describes the changed behaviour.
- For changes crossing the host API, see
  [extension-boundaries](../extension-boundaries/SKILL.md).
