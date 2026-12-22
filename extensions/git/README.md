# @svarness/git

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/git?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/git)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/svarness/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/svarness/svarness/main/assets/readme-hero.png)](https://svarness.com)

Review diffs, stage files and commit without leaving chat.

## Install

```sh
svarness install npm:@svarness/git
```

In an open session, run `/reload`, then `/extensions` to check the
installation.

## Use Git

Run `/git` or ask the agent to open Git. The `open_git` tool opens the
same view and waits for you to close it.

- The left pane shows the current branch, local branches and changed
  files.
- Select a file with arrows and press Space to stage it.
- Review the diff and enter a multiline commit message on the right.
- Press Ctrl+Enter to commit staged changes only.
- Esc closes the view and returns to the chat draft.

The extension never stages or commits while opening the view. Git
commands run in the workspace with the host-provided workspace
environment. Untracked, staged, deleted, renamed, binary and unusual
filenames are handled without shell interpolation.

[Git guide](https://svarness.com/docs/git) ·
[Build and test with the packed CLI](https://github.com/svarness/svarness/blob/main/extensions/README.md)
