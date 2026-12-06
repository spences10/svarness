## What

Clears test-helper duplication and exemption debt from a drift audit.

| | Before | After |
| --- | --- | --- |
| Size baseline entries | 25 on main (27 in the brief) | 22 |
| Lint override file entries | 140 | 140 |
| Lint override groups | 9 | 7 |
| `effect_exempt` | 10 | 10 |

## Changes

- **Test waits.** New private package `@svarness/test-support` with one `until` (10 s default). Used by core, local and terminal tests, replacing 6 copies with different defaults (3 to 15 s). A test-only package was the least awkward option: relative imports across packages are a boundary violation, and per-package copies are the duplication being removed. Policy and devDependencies updated. `frame_with` now sits beside `retry_frame_waits` in `apps/terminal/src/test-frames.ts` and both share one retry loop.
- **smoke.ts keeps its own `until`.** It ships in the CLI (`--smoke`), so it must not depend on a test package; its wait also takes a label.
- **Not merged:** `apps/web/src/server.test.ts` `until` reads an SSE stream; it is a different function with the same name.
- **mount options.** `mount` in `app.test.ts` takes an options object; its `max-params` override is gone.
- **Checks split.** `naming_issues` and `inspect_boundaries` are split into small functions (no behaviour change; checks tests pass). That removes 3 size baseline entries and the `max-depth` override. File walking moved to `tools/checks/files.ts` so `boundaries.ts` stays under 500 lines.
- **Markdown perf test.** The wall-clock ratio (3.68 and 4.57 against 3 under load) flaked. The default suite now counts parser wire operations per chunk (first versus last quarter) in `packages/markdown/src/document.test.ts`, which does not depend on machine speed. The timed render test is kept behind `SVARNESS_PERF=1` (`bun run test:perf`). Both stream a fixed fixture, `packages/markdown/src/fixtures/long.md`, not the README.

## Not changed

- **Lint overrides:** every entry was removed in a trial run with all overrides off; each (rule, file) pair still reports, including `apps/terminal/src/views.ts`, `packages/views/src/validate.ts` and `check-widget.svelte`. Remaining per rule: no-chained-type-assertions 3, no-known-value-widening 12, no-runtime-typeof 34, no-unknown-parameters 28, no-unknown-returns 4, no-unsafe-dictionary-type 14, require-safety-comment-for-type-assertion 45.
- **`effect_exempt` (both reply.svelte):** the `$effect.pre` calls `doc.sync` with the growing `message.text`. A `$derived` cannot do it (it mutates `$state` and would re-parse the whole text per chunk, the O(n squared) cost the perf test guards). Feeding from the stream callback needs `Conversation` (packages/core) to own the document, which is outside this PR's scope. An attachment is an effect underneath and would only hide it.

## Checks

`bun run check`, `bun run test` and `bun run build` pass. No changeset (no user-visible change).
