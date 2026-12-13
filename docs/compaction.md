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

- _Automatic:_ after a turn, once fewer tokens of the model's window
  are left than the Compact automatically setting (F2), the
  conversation compacts before the next message goes. The default is
  16,384 tokens left. Off disables automatic compaction.
- _`/compact [focus]`:_ compacts now. Text after the command tells the
  summary what to focus on.

What happens:

- The cut is at a user message, so a turn is never split. Keep when
  compacting in F2 sets how much recent conversation stays as it is
  (about 20,000 tokens by default). If nothing older is left, nothing
  happens. In a live conversation, each tool call stays with its
  results. Both count towards the cut.
- The current model gets a text transcript with tool calls and the
  first 2,000 characters of each result, without thinking blocks or
  image data. It writes a structured summary without a thinking
  request. A later compaction updates the earlier summary.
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
[packages/model/src/compaction.ts](../packages/model/src/compaction.ts),
[packages/model/src/summary-prompt.ts](../packages/model/src/summary-prompt.ts).
