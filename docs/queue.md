---
title: Queue and steering
description: Send messages and commands while the model is replying.
---

# Queue and steering

The composer stays open while a reply runs.

- **Enter** queues the message, with its image attachments. Queued
  items show above the composer and are sent in order when the turn
  ends.
- **Alt+Enter** steers: the message joins the running turn at its next
  tool step, as a user message after the tool results and before the
  next model request. The transcript shows it as a user message with a
  new reply after it. If the turn makes no further tool call, the
  message stays queued and goes out after the turn. While idle,
  Alt+Enter sends like Enter.
- **Up** on an empty composer takes the newest queued item back into
  the composer to edit; Enter queues it again (at the end). **×**
  removes an item.
- **Esc** stops the reply; the queue then goes out.
- A pending edit or command review is answered first: the queue only
  sends once the turn has ended.
- If a queued message fails to send (the model request errors before
  anything happened), it stays at the front of the queue and sending
  pauses until a turn ends without an error.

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
reply" while a turn runs. They carry `changes: true` in the registry,
[apps/terminal/src/commands.ts](../apps/terminal/src/commands.ts).

## Browser twin

The page shows the same queue with Edit and × per item. Enter queues
during a reply; Alt+Enter or the Steer button steers. Edit takes the
item and its images back into the composer.

Source:
[packages/core/src/queue.svelte.ts](../packages/core/src/queue.svelte.ts)
(the queue),
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts)
(`enqueue`, sending after a turn, steering into a turn),
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts)
(where a steering message joins the request).
