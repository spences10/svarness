---
title: Write your first extension
description:
  Ask svarness to build a custom extension or write one in JavaScript
  or TypeScript. Add a slash command or ask before a shell command.
---

# Write your first extension

An extension can add a slash command or change how a tool call runs.
You can ask for one in chat or
[write the code yourself](#add-a-command). For ready-made features,
[browse official extensions](official-extensions.md).

## Ask svarness to build an extension

In a live session, describe what the command should do and where you
want to use it. For example:

> Build a /review command for this project. List the files staged for
> the next commit. Show me the code before I load it.

1. Review the file in
   [your project’s extensions folder](installing-extensions.md#load-an-extension-automatically).
   Project extensions load in a [trusted workspace](trust.md).
2. Run `/reload`, then `/extensions` to check for errors.
3. Try `/review`. Ask for changes in the same chat and reload after
   each edit.

For a command with a panel or view, ask the agent to follow the
[UI style guide](extension-ui.md#ui-style-guide) and check the layout
in a narrow terminal.

## Add a command

Save this as `where.mts` in your workspace. The default export gets
the [extension API](extension-api.md). Register the command without
the leading slash:

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.register_command({
		name: 'where',
		description: 'Show the workspace folder',
		run: () => api.cwd,
	});
}
```

Start a [live session](getting-started.md#start-your-first-session)
from that folder. The `-e` flag loads the file for this run. Node
removes the type import, so the example needs no build or local
install.

```sh
npx svarness@latest -e where.mts
```

Run `/where` to see the workspace path. To change how it looks,
[add an F2 setting](extension-ui.md#add-a-command-and-an-f2-setting).
If your editor can't find `HarnessApi`,
[point it at the CLI types](extension-api.md#editor-types-outside-a-project).

## Ask before a shell command

Save this as `confirm-shell.mts` in your workspace:

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.on('tool_call', async (call, ctx) => {
		if (call.name !== 'run_command') return;
		const command = api.helpers.text(call.input.command);

		if (!(await ctx.ui.confirm('Run this command?', command)))
			return { block: true, reason: 'Command declined.' };
	});
}
```

Try it for one [live run](getting-started.md#start-your-first-session)
from that folder:

```sh
npx svarness@latest -e confirm-shell.mts
```

1. Run `/extensions` in the terminal and check that the file loaded.
2. Ask the model: `Use run_command to run node --version once.`
3. Choose `No`. The call stops and the model gets the reason and
   extension path. Dismissing the question or stopping the turn also
   counts as No.

This checks `run_command` only. For copyable rules covering file
edits, outside writes, review-only sessions, secrets, destructive
commands, timeouts and coding preferences, see
[Extension examples](extension-examples.md).

## Keep using your extension

Move the file into the
[extensions folder](installing-extensions.md#load-an-extension-automatically)
for one project or every project. Start without `-e` and check
`/extensions`. If it didn't load,
[check the error](installing-extensions.md#change-or-troubleshoot-an-extension).

- [Add tools and hooks, store secrets or publish a package](extension-api.md).
- [Build forms, views, keyboard shortcuts and themes](extension-ui.md).
- [Read session history or start agents](extension-sessions.md).
