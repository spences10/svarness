---
name: svelte-effects
# prettier-ignore
description: Use when adding, reviewing or exempting a Svelte $effect in svarness, to decide whether it syncs with an external system or should be derived state.
---

# When an $effect is right

`tools/checks/runes.ts` defines the UI paths checked for effect
creation. Reading `$effect.tracking()` or `$effect.pending()` does not
create an effect. See `effect_exempt` in `tools/checks/policy.ts` for
file exceptions.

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

For a file in scope, name the external system in the exemption reason.
If a rewrite changes visible behaviour (a loading flash), say so and
ask before keeping it.
