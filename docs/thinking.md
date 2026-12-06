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
  or closes them all in the terminal. The browser twin has the same
  block (click the header).
- Summaries: when a thinking level is set, svarness asks OpenAI
  Responses and Codex models for a `detailed` reasoning summary, which
  they otherwise leave at `auto` and often omit. A provider that sends
  no reasoning text shows "No reasoning text from this provider" in
  the expanded block.

Source:
[packages/model/src/reasoning-summary.ts](../packages/model/src/reasoning-summary.ts),
[apps/terminal/src/thinking.ts](../apps/terminal/src/thinking.ts),
[apps/terminal/src/thinking.svelte](../apps/terminal/src/thinking.svelte),
[apps/web/src/client/thinking.svelte](../apps/web/src/client/thinking.svelte).
