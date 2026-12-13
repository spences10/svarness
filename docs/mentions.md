---
title: '@ mentions'
description:
  Search for workspace files and folders in either composer.
---

# @ mentions

Type `@` at the start of a message or after a space. The terminal and
browser twin show recent mentions and files changed in this
conversation, then top-level folders and files. Type part of a name:
`@cmdpick` finds `command-picker.svelte`. A directory narrows the
search: `@packages/ui/` starts in that folder.

The results unfold when `@` opens the picker, like the `/` menu.
Typing or moving the selection finishes the animation immediately.
[Reduce motion](settings.md) skips it.

| Key            | Action                                                   |
| -------------- | -------------------------------------------------------- |
| Up / Down      | Highlight a result.                                      |
| Tab            | Open a folder or insert a file path.                     |
| Enter or click | Insert the selected file or folder path without sending. |
| Ctrl+G         | Show or hide the first lines of the selected file.       |
| Esc            | Close the picker without changing the draft.             |

Selecting a path inserts text, not file contents. Paths with spaces
use `@"my docs/notes.md"`. The composer lists references above the
draft. Ctrl+G reads the file for display only. The model can read a
referenced file with its tools after you send the message.

In Git workspaces the picker searches tracked files and non-ignored
untracked files. Outside Git it checks `.gitignore` files and skips
`.git` and `node_modules` directories. A truncated list can be
narrowed by typing a directory. A path that isn't listed can still be
typed: press Esc to keep the text.

Sources: [discovery](../packages/local/src/mention-files.ts),
[ranking](../packages/view/src/mention-search.ts),
[paths](../packages/view/src/mentions.ts),
[picker](../packages/ui/src/mention-picker.svelte).
