---
name: one-source
# prettier-ignore
description: Use when adding or moving shared types, limits, decisions or labels, or reviewing architecture notes from check:boundaries.
---

# One source per rule

Search for the behaviour and the values it uses, not just the new
name. Check the imports allowed by `tools/checks/policy.ts`.

- `packages/domain` owns vocabulary shared by independent packages:
  contracts, status values and common limits. Derive types from the
  values when the program needs both.
- `packages/rules` owns decisions over that data that need no state,
  services or renderer. Pass time and settings in as values. Keep a
  decision with its feature if only that feature needs it.
- `packages/core` runs the conversation. `packages/app` connects the
  commands, settings and services. `packages/presentation` formats
  what users see. Keep wording beside its owner, not in a second list
  of labels.

Reuse the owning export directly. If two callers need the same rule
but take different inputs, adapt the inputs instead of copying the
rule. Equal numbers do not always mean equal rules: script length and
output length are independent limits
(`packages/domain/src/limits.ts`).

## Architecture review notes

`pnpm run check:boundaries` reports identical bodies, related names
and separate groups of consumers. Read the implementations and their
callers before deciding whether to share or group them. If they stay
separate, explain the difference in behaviour or dependency direction.

## Tests

Test the behaviour at the owner and keep integration tests for how
callers use it. A test that only compares a wrapper with the function
it calls cannot catch an error in that function.
