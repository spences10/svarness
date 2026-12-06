---
title: Thinking display and level
description:
  Show the model's reasoning, and choose how much it reasons.
---

# Thinking

- Level: the Thinking setting (F2) is Off, Minimal, Low, Medium, High,
  Extra high or Max. Only levels the chosen model accepts are offered;
  it shows for reasoning models.
- Display: reasoning appears as a collapsible block in the reply.
  Collapsed it shows `▸ Thinking… 12s` (or `Thought for 12s`) and the
  latest line of reasoning. A finished block that took under a second
  and said nothing is hidden.
- Ctrl+T opens or closes the block in the terminal; the browser twin
  has the same block.

Source:
[apps/terminal/src/thinking.ts](../apps/terminal/src/thinking.ts),
[apps/terminal/src/thinking.svelte](../apps/terminal/src/thinking.svelte),
[apps/web/src/client/thinking.svelte](../apps/web/src/client/thinking.svelte).
