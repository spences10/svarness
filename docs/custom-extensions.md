---
title: Custom extensions
description:
  Ask before a shell command, add a tool or theme, and check what
  loaded with /extensions and /reload.
---

# Custom extensions

An extension is a JavaScript or TypeScript file that runs as you in
svarness. Read it before loading it. Extensions can ask before a tool
runs, block a call, change what the model reads, add tools or register
[themes](settings.md#personal-themes). They can't add slash commands
or panels.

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
3. Choose `No` on either screen. The call stops and the model gets the
   reason and extension path. Dismissing the question or stopping the
   turn also counts as No.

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
install. Editors that can resolve `svarness` can use its
[extension types](../apps/terminal/src/extensions/user/api.ts).

## Change or troubleshoot an extension

- Edit the file or ask the model to amend it. The model can write to
  your extension folder. After a file-tool edit, svarness tries
  loading the extension to report errors, but keeps the running
  version active.
- Run `/reload` in the terminal to apply changes. Use `/extensions` to
  see loaded files and errors. Tool names and theme names must be
  unique, including built-ins. A failed file registers nothing; the
  others still load.
- If a call is blocked, the model receives the extension's file name.
  The [prompt](../packages/model/src/extensions-prompt.ts) tells it to
  ask rather than edit the rule to get around it. This is an
  instruction, not a security boundary.

## Handle tools and results

- `api.on('tool_call', handler)` runs before a tool, including a
  built-in. The first handler to return `{ block: true, reason }`
  stops the call.
- `api.on('tool_result', handler)` receives the call's `name` and
  `input` plus `text` and `is_error`. Return `{ text }` to replace the
  result for the model. Each handler sees the previous one's text.
- Both handlers get `ctx.cwd`, `ctx.signal`, `ctx.ui.confirm` and
  `ctx.ui.notify(text)` for a notice below the composer.
- `api.helpers.text(value)` returns a string or `''` for a non-string.
  `api.helpers.redact(text)` masks likely secrets.
  `await api.helpers.destructive(command, cwd)` gives a reason the
  command may destroy work Git can't restore, or `undefined`.
- `api.register_tool(tool)` takes a `name`, `description`, JSON Schema
  `parameters` and an async `run(args, signal)` returning `{ text }`
  or `{ text, is_error: true }`. Check the arguments yourself. The
  signal aborts when the turn stops.

## Register a theme

Save a second extension as `desk.mts` in your personal extension
folder. Run `/reload` in the terminal, then choose `Desk` in `/theme`
on either screen.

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
		typography: {
			family: 'Victor Mono',
			weight: 400,
			ligatures: true,
		},
	});
}
```

Only `name` is required. Other fields inherit from a built-in `base`
(`Midnight` by default). Colours use `#RRGGBB`. `styles` can set
`bold` and `italic` for each `syntax` token. `typography` affects only
the browser twin: a local font family, weight from 1 to 1000 and
`ligatures: false` to turn off the font's default ligatures. The
browser falls back to monospace. The terminal uses its own font.

Source:
[extension folders and confirmations](../apps/terminal/src/extensions/user/index.ts),
[loader](../apps/terminal/src/extensions/user/load.ts),
[handlers](../apps/terminal/src/extensions/user/registry.ts) and
[theme validation](../packages/app/src/settings/registered-theme.ts).
