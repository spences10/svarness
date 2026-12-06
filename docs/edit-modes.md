---
title: Edit modes (auto and ask)
description: How the model's file edits are applied or reviewed.
---

# Edit modes

The model changes files with `edit_file` (replace one exact, unique
snippet) or `write_file` (create or rewrite; missing folders are
created). Each write shows inline as a diff.

- Auto (default): writes apply immediately.
- Ask: each write waits in a review panel. Enter applies, A applies
  and switches to auto, E edits the contents first (Ctrl+Enter when
  done), Esc declines. The model is told the outcome and carries on.

Switch with Shift+Tab, `/mode`, `--ask` at launch, or the Edit mode
setting (default for new launches; Shift+Tab is session-only).

Safety:

- Writes are compare-and-swap: if the file changed on disk since the
  model's snapshot, nothing is written and the model is told to
  re-read.
- The writer rejects symlinks, hard links, private names and paths
  outside the workspace
  ([packages/local/src/workspace-tools.ts](../packages/local/src/workspace-tools.ts)).
- Esc while a reply runs stops it and declines any pending edit.
- Inline diff length is the Inline diff setting (6, 12, 24 lines,
  full).

Source:
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts).
