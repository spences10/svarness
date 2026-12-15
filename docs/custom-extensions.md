---
title: Custom extensions
description:
  Add commands, settings, tools, checks and themes. Inspect extensions
  with /extensions and apply changes with /reload.
---

# Custom extensions

An extension is a JavaScript or TypeScript file that runs as you in
svarness. Read it before loading it. The
[public API](../packages/domain/src/extension-api.ts) lets you add
slash commands, settings, tools and themes, ask questions, intercept
tool calls and report on changed files. The bundled
[language server extension](../extensions/lsp/src/extension.ts) uses
the same API.

## Ask before a shell command

Save this as `confirm-shell.mts` in your workspace:

```ts
import type { ExtensionApi } from 'svarness';

export default function (api: ExtensionApi) {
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

This checks `run_command` only. It doesn't restrict file tools, other
programs or the extension itself. For narrower rules, see the examples
for
[destructive commands](../apps/terminal/src/extensions/user/examples/confirm-destructive.ts),
[coding preferences](../apps/terminal/src/extensions/user/examples/coding-preferences.ts)
and
[redacting results](../apps/terminal/src/extensions/user/examples/redact.ts).

## Load an extension automatically

- _Every project:_ put the file in `~/.config/svarness/extensions/`,
  or `$XDG_CONFIG_HOME/svarness/extensions/` if set.
- _One project:_ use `.svarness/extensions/` in the workspace. These
  files load only with [project trust](trust.md). An explicit `-e`
  loads the named file independently of that decision.

Use `.ts`, `.mts`, `.js` or `.mjs`, or a folder with an `index.ts` or
`index.js`. Export a function as the default. Node removes the
`import type` line above, so the example needs no build or local
install. `api.cwd` is the workspace folder. Setup can be async.

## Turn extensions on or off

Run `/extensions` to see current and pending switches, loaded files
and errors. In [F2 → Extensions](settings.md#extensions), choose a
bundled extension or a file. The file's hint shows its absolute path.
The switch follows that path, even for a file passed with `-e`.
Switching a file on does not grant trust to its project.

Run `/reload` to apply pending changes in the same session. Disabled
files are not imported. A renamed file gets its own switch.

## Change or troubleshoot an extension

- Edit the file or ask the model to amend it. After a file-tool edit,
  svarness tries loading the enabled extension to report errors. The
  running version stays active until `/reload`.
- Use `api.on_dispose(cleanup)` to release resources on unload, after
  an edit check or if setup fails.
- Tool, command and theme names must each be unique, including
  built-ins. If setup fails, the file registers nothing. Other files
  still load. Check `/extensions` for the error.
- If a call is blocked, the model receives the extension's file name.
  The [prompt](../packages/model/src/extensions-prompt.ts) tells it to
  ask rather than edit the rule to get around it. This is an
  instruction, not a security boundary.

## Add a command and an F2 setting

This file adds `/where`. Change _Show folder_ in F2 → Extensions and
run `/where` again. The function returned by `register_setting` reads
the current value without a reload.

```ts
import type { ExtensionApi } from 'svarness';

export default function (api: ExtensionApi) {
	const show = api.register_setting({
		key: 'folder',
		label: 'Show folder',
		hint: 'How /where shows the workspace.',
		options: [
			{ value: 'full', label: 'Full path' },
			{ value: 'short', label: 'Name only' },
		],
		default: 'full',
	});
	api.register_command({
		name: 'where',
		description: 'Show the workspace folder',
		run() {
			if (show() === 'full') return api.cwd;
			return api.cwd.split('/').pop() || api.cwd;
		},
	});
}
```

- `register_setting` saves the choice by file path and `key`. Keys
  must be unique within a file. Option values must be distinct and
  include `default`.
- `register_command` takes the name without `/`. Its `run(args, ctx)`
  gets the arguments as text. Return a message or nothing. With
  `takes_args: true`, picking the command puts it in the composer for
  you to finish.

## Ask a question

Commands and event handlers get `ctx.cwd`, `ctx.signal` and `ctx.ui`.
The signal aborts on unload or when the associated turn stops. The
prompts share the [question panel](ask-user.md#other-prompts).

- `await ctx.ui.confirm(question, detail)` returns true only for Yes.
  `detail` is optional.
- `await ctx.ui.select(question, options)` returns the chosen string.
  Use distinct, non-empty strings.
- `await ctx.ui.input(question)` returns typed text. Both `input` and
  `select` return `undefined` on dismissal or cancellation.
- `ctx.ui.notify(text)` shows a notice below the composer.

## Handle tools and results

- `api.on('tool_call', handler)` runs before a tool, including a
  built-in. The first handler to return `{ block: true, reason }`
  stops the call.
- `api.on('tool_result', handler)` receives the call's `name` and
  `input` plus `text` and `is_error`. Return `{ text }` to replace the
  result for the model. Each handler sees the previous one's text.
- `api.on('files_changed', handler)` runs after a turn applies file
  edits. Its first argument is `{ files }`, the changed paths. Return
  Markdown to append to the reply, or nothing. Shell commands don't
  report changed paths.
- `api.helpers.text(value)` returns a string or `''` for a non-string.
  `api.helpers.redact(text)` masks likely secrets.
  `await api.helpers.destructive(command, cwd)` gives a reason the
  command may destroy work Git can't restore, or `undefined`.
- `api.register_tool(tool)` takes a `name`, `description`, JSON Schema
  `parameters` and an async `run(args, signal)` returning `{ text }`
  or `{ text, is_error: true }`. Check the arguments yourself. The
  signal aborts when the turn stops.

## Register a theme

Save this file as `desk.mts` in your personal extension folder. Run
`/reload`, then choose `Desk` in `/theme`.

```ts
import type { ExtensionApi } from 'svarness';

export default function (api: ExtensionApi) {
	api.register_theme({
		name: 'Desk',
		base: 'Midnight',
		background: '#182024',
		accent: '#86d5bd',
		syntax: { keyword: '#ebbd88' },
		styles: { keyword: { bold: true }, comment: { italic: true } },
	});
}
```

Only `name` is required. Other fields inherit from a built-in `base`
(`Midnight` by default). Colours use `#RRGGBB`. `styles` can set
`bold` and `italic` for each `syntax` token. The terminal uses its own
font.

Source:
[extension folders and confirmations](../apps/terminal/src/extensions/user/index.ts),
[loader](../apps/terminal/src/extensions/user/load.ts),
[handlers](../apps/terminal/src/extensions/user/registry.ts),
[settings](../packages/app/src/settings/extension-choices.svelte.ts)
and
[theme validation](../packages/app/src/settings/registered-theme.ts).
