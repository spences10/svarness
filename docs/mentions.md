---
title: '@ mentions'
description: Refer to workspace files and folders from a chat message.
---

# @ mentions

- Type `@` in a message to open the file picker. Type to filter, Up /
  Down to highlight, Tab or Enter to insert the path or open the
  folder, Esc to dismiss without changing the draft.
- A mention is a reference only. Picking it does not read the file or
  send the message.
- Paths with spaces are written `@"path with spaces"`.
- The system prompt tells the model that `@path` is a workspace path
  and to omit the marker and quotes when calling tools.

Source:
[apps/terminal/src/composer/mentions.ts](../apps/terminal/src/composer/mentions.ts).
