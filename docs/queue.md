---
title: Queue and steering
description: Send messages and commands while the model is replying.
---

# Queue and steering

The composer stays open while a reply runs.

- **Enter** steers: the message, with its image attachments, joins the
  running turn at its next tool step, as a user message after the tool
  results and before the next model request. The transcript shows it
  as a user message with a new reply after it. If the turn makes no
  further tool call, the message stays queued and goes out after the
  turn.
- **Ctrl+Enter** queues the message. Queued items show above the
  composer and are sent in order when the turn ends. While idle,
  Ctrl+Enter sends like Enter.
- The setting **Enter during a reply** (F2) swaps the two: with Queue,
  Enter queues and Ctrl+Enter steers. The key line under the composer
  names what each does.
- Two more settings (F2) choose how waiting messages go out, as in
  Pi's `steeringMode` and `followUpMode`. **Steering delivery**: All
  together (default) joins every steering message waiting into one
  user message at the tool step; One at a time sends the oldest at
  each step and the rest at later steps. **Queue delivery**: One at a
  time (default) sends one per turn; All together joins every message
  waiting into one user message for a single turn, with all their
  images. A queued command is never joined: it ends the group and runs
  in its place. Pi's own default for both is one at a time; svarness's
  steering default has always been all together, so it stays.
- When either mode joins messages, [image chips](images.md) are
  numbered across the whole message in attachment order
  ([packages/core/src/steering.ts](../packages/core/src/steering.ts)).
- **Up** on an empty composer takes the newest queued item back into
  the composer to edit; clicking an item's text does the same for that
  item. Enter queues it again in its old place (first, if the items
  after it have already gone out). **×** removes an item.
- **Esc** stops the reply; the queue then goes out.
- If a queued message fails to send (the model request errors before
  anything happened), it stays at the front of the queue and sending
  pauses until a turn ends without an error.

## Tool calls

A turn has no limit on tool rounds: it runs until the model answers or
you stop it with Esc. One model response may make at most 64 tool
calls
([packages/model/src/protocol.ts](../packages/model/src/protocol.ts)).

## Commands during a reply

The command picker opens and Tab-completes during a reply. Commands
that change the conversation or session are queued like a message, can
be edited or removed the same way, and run in their place in the queue
once the turn ends; [commands](commands.md) lists them. While a panel
opened by a queued command is up, the rest of the queue waits; it goes
on when the panel closes (`queue_paused` in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte)).

## Browser twin

The page shows the same queue, drawn by the same component
([packages/ui/src/queue-list.svelte](../packages/ui/src/queue-list.svelte)):
click an item's text with an empty composer to edit it and its images.
If you start typing before the item arrives, it opens after you send
that draft
([browser-draft.svelte.ts](../apps/web/src/client/browser-draft.svelte.ts)).
Edited messages and commands return to their place in the queue. ×
removes an item. Enter and Ctrl+Enter steer and queue as in the
terminal. The page has no ↑ key for the last item.

Source:
[packages/core/src/queue.svelte.ts](../packages/core/src/queue.svelte.ts)
(the queue and its delivery modes),
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts)
(`enqueue`, sending after a turn, steering into a turn),
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts)
(where a steering message joins the request).
