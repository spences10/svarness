---
title: Compaction
description:
  Older turns replaced by a summary the model writes when the context
  fills up.
---

# Compaction

Compaction replaces the turns before the recent ones with a summary
the model writes. Only what is sent to the model changes: the
transcript, `/history`, search and `/rewind` still have every turn.

- **Automatic:** after a turn, once fewer tokens of the model's window
  are left than the Compact automatically setting (F2), the
  conversation compacts before the next message goes. The default is
  Pi's `DEFAULT_COMPACTION_SETTINGS`: 16,384 tokens left.
- **`/compact [focus]`:** compacts now. It uses Keep when compacting
  even when automatic compaction is off. Text after the command tells
  the summary what to focus on.

What happens:

- The cut is at a user message, so a turn is never split. The latest
  turns, about 20,000 tokens by default (Pi's `keepRecentTokens`; Keep
  when compacting in F2 sets it), stay as they are. If nothing older
  is left, nothing happens. In a live conversation, each tool call
  stays with its results. Pi counts both when choosing the cut and
  includes them in the summary request, truncating long results.
- The current model writes the summary with Pi's
  `generateSummaryWithUsage`, without thinking. A later compaction
  updates the earlier summary instead of starting over.
- Kept beside the summary whatever it says: the files the summarised
  turns edited, the skills they read, the widgets pinned at the time,
  and files reverted with `/undo` since.
- A card above the first kept message, in the terminal and the browser
  twin, says how many turns it covers and the context before and after
  (an estimate). Click it, or press Ctrl+T in the terminal, to read
  the summary. The context meter drops to the estimate until the next
  request.
- The summary is saved with the session. Tool rounds stay in memory
  across [`/reload`](sessions.md#saved-sessions) until summarised or
  the conversation closes. `/resume` sends the saved summary and
  recent transcript, without raw tool rounds.

Cost: the summary is one request, recorded in `/usage` as the side
request kind `compaction`. Its input is the summarised turns: up to
the model's window less the kept turns and the reserve.

Undo, rewind and branch: `/undo` works across a compaction; the next
request lists the reverted files beside the summary. Rewinding or
branching at or before the turn that carries a compaction drops it,
and the notice says so. The transcript of those turns is sent again;
raw tool rounds already summarised are not restored.

Source:
[packages/core/src/compaction.ts](../packages/core/src/compaction.ts),
[packages/model/src/compaction.ts](../packages/model/src/compaction.ts).
