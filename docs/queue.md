---
title: Queue and steering
description: Send messages and commands while the model is replying.
---

# Queue and steering

The composer stays open while a reply runs.

- **Enter** queues the message, with its image attachments. Queued
  items show above the composer and are sent in order when the turn
  ends.
- **Ctrl+Enter** steers: the message joins the running turn at its
  next tool step, as a user message after the tool results and before
  the next model request. The transcript shows it as a user message
  with a new reply after it. If the turn makes no further tool call,
  the message stays queued and goes out after the turn. While idle,
  Ctrl+Enter sends like Enter.
- Two settings (F2) choose how waiting messages go out, as in Pi's
  `steeringMode` and `followUpMode`. **Steering delivery**: All
  together (default) joins every steering message waiting into one
  user message at the tool step; One at a time sends the oldest at
  each step and the rest at later steps. **Queue delivery**: One at a
  time (default) sends one per turn; All together joins every message
  waiting into one user message for a single turn, with all their
  images. A queued command is never joined: it ends the group and runs
  in its place. Pi's own default for both is one at a time; svarness's
  steering default has always been all together, so it stays.
- **Up** on an empty composer takes the newest queued item back into
  the composer to edit; clicking an item's text does the same for that
  item. Enter queues it again in its old place (first, if the items
  after it have already gone out). **×** removes an item.
- **Esc** stops the reply; the queue then goes out.
- A pending edit or command review is answered first: the queue only
  sends once the turn has ended.
- If a queued message fails to send (the model request errors before
  anything happened), it stays at the front of the queue and sending
  pauses until a turn ends without an error.

## Tool round limit

A turn that reaches its tool rounds (F2 "Tool rounds per turn",
default 100) pauses before the next round and asks "Continue for
another N rounds?" in the composer title. Enter on an empty composer
continues for as many rounds again; Esc stops the turn and keeps what
it did so far. A steering message (Ctrl+Enter) also continues it, and
joins after that round's tool results. One model response may make at
most 64 tool calls.

Off (the last choice) sets no limit and never pauses, so a session can
run unattended. A model that loops then keeps spending until you stop
the turn with Esc; there is no cost or time budget. Source:
`on_round_limit` in
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts),
`continue_turn` in
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts).

## Commands during a reply

The command picker opens and Tab-completes during a reply. Commands
that leave the conversation alone run at once: `/help`, `/settings`
(F2), `/theme`, `/mode`, `/check`, `/tools`, `/usage`, `/watch`,
`/widgets`, `/pin`, `/unwatch`, `/web`, `/codemode`, and `/model`
(used from the next request on).

Commands that change the conversation or session (`/history`, `/new`,
`/undo`, `/rewind` and branch, `/login`, `/logout`) are queued like a
message, can be edited or removed the same way, and run in their place
in the queue once the turn ends. The picker marks them "after the
reply" while a turn runs. While a panel such a command opened is up
(`/rewind` and branch, `/history`, `/login`, `/logout`), the rest of
the queue waits; it goes on when the panel closes. They carry
`changes: true` in the registry,
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts).

## Browser twin

The page shows the same queue with Edit and × per item. Enter queues
during a reply; Ctrl+Enter steers, as in the terminal, with no button.
Edit takes the item and its images back into the composer. At the tool
round limit the status bar asks to continue, with a Continue button;
Stop ends the turn.

Source:
[packages/core/src/queue.svelte.ts](../packages/core/src/queue.svelte.ts)
(the queue and its delivery modes),
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts)
(`enqueue`, sending after a turn, steering into a turn),
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts)
(where a steering message joins the request).
