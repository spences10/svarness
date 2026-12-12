---
title: File edits
description:
  How the model changes files, and when a write is not made.
---

# File edits

The model changes files with `edit_file` (replace one exact, unique
snippet) or `write_file` (create or rewrite; missing folders are
created). Each write applies at once.
[Compact activity](settings.md#appearance) lists the files changed.
Click the summary to see each diff inline. The file tools read and
write any path the operating system lets the svarness process use.

- The file before and after an edit or write must be UTF-8 text of at
  most 256 KiB. Both tools reject binary data, including embedded NUL.
- Writes are compare-and-swap: if the file changed on disk since the
  model's snapshot, nothing is written and the model is told to
  re-read.
- Esc while a reply runs stops it.
- Inline diff length is the Inline diff setting (6, 12, 24 lines,
  full).
- A turn's changes can be reverted (see
  [undo-rewind-branch](undo-rewind-branch.md)).

To stop or ask before a call, add an extension that handles
`tool_call` (see [extensions](extensions.md#your-own-extensions)).

Source:
[packages/core/src/conversation.svelte.ts](../packages/core/src/conversation.svelte.ts),
[packages/core/src/change-run.ts](../packages/core/src/change-run.ts),
[packages/core/src/file-text.ts](../packages/core/src/file-text.ts).
