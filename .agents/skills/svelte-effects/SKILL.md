---
name: svelte-effects
# prettier-ignore
description: Use when adding, reviewing or exempting a Svelte $effect in svarness, to decide whether it syncs with an external system or should be derived state.
---

# When an $effect is right

`pnpm run check` flags effect creation in `apps/terminal/src`,
`apps/web/src` and `packages/ui/src` (`tools/checks/runes.ts`), except
in files listed in `effect_exempt` (`tools/checks/policy.ts`). Status
queries are allowed.

Rule: an `$effect` syncs Svelte state with something Svelte does not
track (https://svelte.dev/docs/svelte/$effect).

## Valid

- DOM work: theme on `<html>`, scroll position.
- An iframe (`postMessage`), the network (SSE push, fetch on change),
  SQLite writes, an emitter outside Svelte.
- Feeding streamed text into an untracked parser.
- Keeping the last value on screen while a promise refreshes, when
  `{#await}` would flash a loading state.

## Rewrite instead

- Copying or resetting one piece of state from another: use `$derived`
  (writable `$derived` when the user can override it) or `{#key}`.
- Resolving a promise into state with no stale-value need: `{#await}`.
- Work that belongs in the event handler that caused the change.

## Exempting

Only files in scope need an exemption. Check that each reason names
the external system or explains why a stale value must stay visible.
If a rewrite changes visible behaviour (a loading flash), say so and
ask before keeping it.
