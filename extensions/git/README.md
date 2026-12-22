# @svarness/git

Review and commit local Git changes from svarness.

## Install

```sh
svarness install npm:@svarness/git
```

Reload the session, then run `/git`.

- The left pane shows the current branch, local branches and changed files.
- Select a file with arrows and press Space to stage it.
- Review the diff and enter a multiline commit message on the right.
- Press Ctrl+Enter to commit staged changes only.
- Esc closes the view and returns to the chat draft.

The extension never stages or commits while opening the view. Git commands run in the workspace with the host-provided workspace environment. Untracked, staged, deleted, renamed, binary and unusual filenames are handled without shell interpolation.
