---
title: Getting started
description:
  Install with npx, check Node.js, try the offline demo and run your
  first edit and test in the terminal or browser.
---

# Getting started

## Installation with npx and Node.js

The [svarness launcher](../apps/terminal/cli.js) needs
[Node.js](https://nodejs.org/) 26.4 or later. Check the version in
your terminal, then run the npm package without a global install:

```sh
node --version
npx svarness@latest --help
```

The launcher adds `--experimental-ffi` for the terminal renderer. If
you prefer a global install, run `npm install -g svarness` and use
`svarness` in place of `npx svarness@latest` below.

## Try the offline demo

```sh
npx svarness@latest --demo
```

`npx` may need to download the package. The
[tour](../packages/app/src/demo.ts) itself needs no network, account
or API key. A scripted model works on real files in a temporary
folder, not your project.

- Type `1` and press Enter. Use `next` to advance or `tour` to list
  the steps.
- To jump straight to an edit, send `fix the greeting`. Click
  `greet.ts` to inspect the diff, then type `/undo` and press Enter.
- Press Ctrl+C twice to quit. Start without `--demo` for live chat.

## Start your first session

Open a terminal in the project you want to work on. For a disposable
project with a failing test, use the
[worked example](examples.md#fix-a-failing-test).

```sh
npx svarness@latest
```

The current directory is the workspace. To use another folder, pass
`--workspace DIR` ([launch options](../packages/app/src/args.ts)).
Type `/` in the input box to browse [commands](commands.md).

### Check trust and approvals

If svarness asks whether to trust the project, the decision covers
project [MCP servers](mcp.md) and
[custom extensions](custom-extensions.md). Choose `Do not trust` if
you haven't reviewed them. Use `/trust` to change the
[decision](trust.md) later.

F2 → [Approvals](settings.md#approvals) controls prompts, not access
to your files. Live chat sends conversation history and tool results
to your provider. By default, [file edits](file-edits.md) apply at
once and [shell commands](shell.md) run as you, without asking. The
workspace is a starting folder, not a sandbox.

### Choose a provider and model

1. Run `/login` in the terminal. Choose your provider and follow the
   sign-in or API key prompt. If you already set a provider key in the
   environment, go straight to `/model`.
2. Run `/model` and pick a model. Check its name in the header.
3. To use this selection for new sessions, run `/model default`. See
   [providers and login](providers.md) for other options.

### Make your first edit and run a test

Start with a question. For example:

> Find one small test in this project. Show me what it checks and how
> to run just that test. Don't edit files or run commands yet.

Check the suggested command before continuing. If it fits your
project, send:

> Add one edge case to that test file using `edit_file`. Run just that
> test file. Don't install anything or change production code.

Click the edited file to see the diff. Click the command to check its
output and exit status. Esc stops a running reply; it doesn't roll
back work already done.

### Open the browser twin with /web

Run `/web` in the terminal. The [browser twin](web.md) shows the same
session, including the diff and test output. Keep the terminal running
and the link private: anyone who can use it can send messages and
change settings.

### Undo the edit or return later

- `/undo` reverts recorded edits from the latest turn with changes,
  not shell commands or the conversation. Check the result: a file
  changed since the edit is skipped. See
  [undo and rewind](undo-rewind-branch.md).
- To come back later, use `/name` followed by a name, then quit with
  Ctrl+C twice. Start in the same workspace and pick the saved
  [session](sessions.md) from `/history`.

## Troubleshooting

- _Node version error:_ run `node --version` in the same shell as
  `npx`. Switch to a supported version before trying again.
- _Model providers unavailable:_ exit the offline demo. If `/model`
  lists no models in a live session,
  [check credentials](providers.md).
- _Wrong files:_ quit and restart with `--workspace` followed by the
  project path. Type `@` to [browse the workspace](mentions.md).
- _No browser tab:_ open the full link printed by `/web` on the same
  machine. After restarting svarness, run `/web` for a new link.
