---
title: Undo, rewind and branch
description:
  Revert file changes, go back to an earlier turn, or fork a session.
---

# Undo, rewind and branch

In a live session, each applied [file edit](file-edits.md) keeps the
path and the full text before and after the change on the reply that
made it. Undoing a new file removes it.

- `/undo` (Ctrl+Z with an empty composer) reverts the file changes of
  the latest turn that has any. Run again to go back another turn. The
  conversation text stays; changes show as `Reverted` and the next
  request tells the model. The terminal and browser both name skipped
  and failed files.
- `/rewind` (Esc Esc with an empty composer) lists turns, newest
  first. Up / Down to choose, then Enter rewinds conversation and
  files of that turn and later, `c` rewinds the conversation only, `b`
  branches. Rewinding puts the turn's message back in the composer.
  Usage of the dropped turns is forgotten.
- A branch is a new saved session holding the messages before that
  turn. The original is untouched and no files change. `/history`
  shows it as `↳ title (from turn N)` under its parent.

After a compaction, `/undo` still works and the next request lists the
reverted files beside the summary. Rewinding or branching at or before
the turn that carries a compaction drops it, and the notice says so
(see compaction).

Reverting is compare-and-swap, newest change first: a file is restored
only if it still holds what the change wrote. A file you edited since
is skipped and reported, for example
`Reverted 2 changes · 1 skipped: greet.ts changed since`. Undo and
rewind wait for an idle session.

## Saved undo data

[History](../packages/history/src/index.ts) saves the text only if the
full before and after versions together fit in 256 KiB of UTF-8 per
change. For a new file, only the new text counts.

For example, you can undo a one-byte addition to a 200 KiB file in the
live session. The two versions total 400 KiB plus one byte, so history
saves the path and status but neither version. After you resume,
`/undo` and rewind with files report that change as failed and leave
the file alone. [Session retention](sessions.md#saved-sessions) can
also remove saved undo data.

## Observability

The observability log records an undo, and each turn a rewind drops,
as a `revert` event
([observability](observability.md#what-is-recorded)); a branch writes
nothing.

Source:
[packages/app/src/revert-text.ts](../packages/app/src/revert-text.ts),
[packages/app/src/commands/session-commands.ts](../packages/app/src/commands/session-commands.ts),
[packages/core/src/change-run.ts](../packages/core/src/change-run.ts),
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts).
