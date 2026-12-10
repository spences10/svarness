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
  latest line of reasoning, with inline markdown (`**bold**`) removed.
  Expanded, the reasoning renders as markdown. A finished block that
  took under a second and said nothing is hidden.
- Click the header (chevron) to open or close one block; Ctrl+T opens
  or closes them all in the terminal, and the folded rest of a long
  message of your own with them. The browser twin has the same block
  (click the header).
- Summaries: pi-ai asks OpenAI Responses and Codex models for an
  `auto` reasoning summary. Set `SVARNESS_REASONING_SUMMARY` to
  `concise` or `detailed` to ask for another one, and
  `SVARNESS_DEBUG_PAYLOAD=1` to print the outgoing `reasoning` field
  to stderr (run with `2>payload.log`). While a reply is thinking with
  no text yet the block says "Waiting for reasoning…"; a finished
  reply from a provider that sent none says "No reasoning text from
  this provider".

Source:
[packages/model/src/reasoning-summary.ts](../packages/model/src/reasoning-summary.ts),
[apps/terminal/src/thinking.ts](../apps/terminal/src/thinking.ts),
[apps/terminal/src/thinking.svelte](../apps/terminal/src/thinking.svelte),
[apps/web/src/client/transcript/thinking.svelte](../apps/web/src/client/transcript/thinking.svelte).
