---
title: Git (/git)
description:
  Review staged and unstaged diffs, stage individual files and commit
  from a terminal session without losing your chat draft.
---

# Git

Run `/git` in a Git repository to see the current branch, local
branches and changed files. To open the same view from chat, ask “Show
me my working tree in Git.” The `open_git` tool waits for you to close
the view. Opening it does not stage or commit anything.

## Install the Git extension

The extension calls the local Git executable. With Git on your path,
run:

```sh
svarness install npm:@svarness/git
```

In an open session, run `/reload`, then check `/extensions`.

## Review and commit

1. Use ↑ and ↓ to select a file. The diff separates changes already
   staged from changes still in the working tree.
2. Press Tab to scroll the diff. Shift+Tab takes you back to the file
   list. Press Space on a file to stage the whole file, including any
   edits made since it was last staged.
3. Tab to the commit message. Enter adds a line. Ctrl+Enter commits
   everything currently staged, including files you staged outside
   svarness. If Git reports an error, the message stays editable.
4. Press Esc to return to your chat draft.

To see what an earlier reply changed instead of what is on disk now,
use [Diff Review](diff-review.md).
