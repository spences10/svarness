---
title: Extensions in the terminal app
tags: [extensions, contributing]
---

# Extensions in the terminal app

The core is what the app always has, in
[apps/terminal/src/app.svelte](../apps/terminal/src/app.svelte) and
[packages/app/src/commands/commands.ts](../packages/app/src/commands/commands.ts):
sessions, the model, settings and the composer. An extension plugs
into the core through one contract.

An extension is a folder under `apps/terminal/src/extensions/` with an
`index.ts` that exports one `Extension`. The list of extensions is
[apps/terminal/src/extensions/index.ts](../apps/terminal/src/extensions/index.ts).
Adding an extension means adding its folder and one line to that list.

/talk, ask_user, the language-server tools, the MCP servers and the
agent tools are extensions:
[apps/terminal/src/extensions/talk/](../apps/terminal/src/extensions/talk/index.ts),
[apps/terminal/src/extensions/ask-user/](../apps/terminal/src/extensions/ask-user/index.ts),
[apps/terminal/src/extensions/lsp/](../apps/terminal/src/extensions/lsp/index.ts),
[apps/terminal/src/extensions/mcp/](../apps/terminal/src/extensions/mcp/index.ts),
[apps/terminal/src/extensions/agents/](../apps/terminal/src/extensions/agents/index.ts).

## What an extension declares

The type is in
[apps/terminal/src/extensions/extension.ts](../apps/terminal/src/extensions/extension.ts).

| Part       | What it does                                                                      |
| ---------- | --------------------------------------------------------------------------------- |
| `commands` | Slash commands. They show in the picker, `/help` and the system prompt.           |
| `start`    | Runs once in a live session, given `auth_path` and `cwd`. Not called in the demo. |
| `tools`    | Tools the model may call, read at the start of each turn.                         |
| `report`   | After a turn that applied changes: markdown for the reply about them.             |
| `web`      | Its part in the browser twin, or `{ terminal_only: reason }`. Required.           |
| `mount`    | Runs once while the app starts. Returns the parts below.                          |
| `run`      | Handles the extension's commands: a message, a panel to open, or nothing.         |
| `panel`    | Makes a panel by id, with `extension_panel(component, props)`.                    |
| `key`      | Sees keys while the composer has them; returns true when it used one.             |
| `title`    | The composer's title while the extension is busy.                                 |
| `dispose`  | Runs when the app closes.                                                         |

## Tools for the model

`tools(state)` returns `ExtraTool`s
([packages/core/src/contracts.ts](../packages/core/src/contracts.ts)):
a `name`, a `description`, a JSON Schema object for `parameters`, and
`run(args, signal)`. `args` is what the model sent, unchecked, so
`run` parses it. `run` resolves to
`{ text, images?, is_error?, shown? }`: `text` goes back to the model
(cut at 32,000 characters, never stored in the context sidecar),
`images` (`{ data, mime }`, base64 data) go back after it as images,
and `shown` is markdown the reply shows the user after the call.
`signal` aborts when the turn is stopped. An image over 7 million
base64 characters is left out with a note in `text`. A model that
takes no images gets a placeholder in its place, as Pi does for any
tool image. `state` is what `start` returned, and undefined in the
offline demo, where an extension offers no tools.

[apps/terminal/src/extensions/index.ts](../apps/terminal/src/extensions/index.ts)
collects them (startup fails if two extensions share a tool name),
[apps/terminal/src/main.ts](../apps/terminal/src/main.ts) passes them
to the conversation, and
[packages/model/src/tools/extra.ts](../packages/model/src/tools/extra.ts)
offers them with the built-in tools. A tool that needs the user opens
a panel with the host's `open_panel(panel)`. If another panel is open
the new one waits until it closes; `waiting()` says whether it still
does, and `close()` takes it away again.

## After a turn that changed files

`report(state)` returns a function that gets the paths of the files a
turn changed and an abort signal, and resolves to markdown or
undefined.
[packages/core/src/turn-checks.ts](../packages/core/src/turn-checks.ts)
runs it after the check command, and adds the text to the reply, which
shows on both screens and goes to the model with the reply. A throw is
shown as a line in the reply. `state` is what `start` returned;
`LiveContext` also gives `cwd`, the workspace folder.

## In the browser twin

An extension's `web.part` returns a `WebExtension`
([apps/web/src/routes/extension.ts](../apps/web/src/routes/extension.ts)):
`GET /ext/<id>/state` and a WebSocket at `/ext/<id>/socket`, behind
the same token as the rest of the page; a socket also needs the page's
Origin. The page's half is a folder under
[apps/web/src/client/extensions/](../apps/web/src/client/extensions/index.ts)
with the same id, listed there, which the composer mounts: keys, a
title above the composer, a button beside it, and a form above it
(`client_form`).

## Your own extensions

svarness itself restricts nothing: no approvals, no file rules, no
sandbox around the model's tools. To add a restriction, or any other
behaviour, write an extension of your own, as in Pi. Code:
[apps/terminal/src/extensions/user/](../apps/terminal/src/extensions/user/index.ts)
(`index.ts`, `registry.ts`, `load.ts`). Three examples to copy are in
[examples/](../apps/terminal/src/extensions/user/examples/):
`confirm-destructive.ts` asks before a command that may destroy work,
`redact.ts` masks likely secrets in every tool result, and
`coding-preferences.ts` blocks commands and new file text that match a
list of rules you edit at the top of the file.

The `guardrails.json` files of versions 0.4.0 and 0.5.0
(`~/.config/svarness/guardrails.json` and a project's
`.svarness/guardrails.json`) are not read; extensions replaced them.

Where they load from:

- `$XDG_CONFIG_HOME/svarness/extensions/`
  (`~/.config/svarness/extensions/` when unset): every project.
- `.svarness/extensions/` in a project: only once the folder is
  trusted, which asks the project trust question (see
  [trust](trust.md)).
- `-e FILE` on the command line: that file, for this run.

A file is `.ts`, `.mts`, `.js` or `.mjs`, or a folder with an
`index.ts` or `index.js`. Its default export is a function that gets
the API:

| Call                                | What it does                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `on('tool_call', handler)`          | Runs before any tool, built-in ones included. Return `{ block: true, reason }` to stop the call; the model reads it. |
| `on('tool_result', handler)`        | Runs after a tool. Return `{ text }` to replace what the model reads.                                                |
| `register_tool(tool)`               | Adds a tool the model may call: `name`, `description`, `parameters` (JSON Schema) and `run(args, signal)`.           |
| `register_theme(theme)`             | Adds a named palette to `/theme` in the terminal and browser twin.                                                   |
| `helpers.text(value)`               | An argument as text: the value when it is a string, otherwise `''`.                                                  |
| `helpers.redact(text)`              | The text with likely secrets replaced by `[REDACTED:…]`.                                                             |
| `helpers.destructive(command, cwd)` | Resolves to why a shell command may destroy work Git cannot restore, or undefined.                                   |

The types are the types of the `svarness` package
([api.ts](../apps/terminal/src/extensions/user/api.ts)), so a
TypeScript file imports them with `import type`. Node drops that line
when it loads the file, so nothing needs installing to run it; your
editor shows the types where it can resolve `svarness`.

A handler gets the call (`name`, `input`; a result also has `text` and
`is_error`) and a context: `cwd`, `signal` (aborts when the turn is
stopped), `ui.confirm(question, detail)`, which asks yes or no on the
same question channel as `ask_user` and returns false on No, a
dismissal or a stopped turn, and `ui.notify(text)`, which shows a line
under the composer. The first handler that blocks wins; each
`tool_result` handler sees the text the one before it left.

```ts
// ~/.config/svarness/extensions/confirm-rm.ts
import type { ExtensionApi } from 'svarness';

export default function (svarness: ExtensionApi) {
	svarness.on('tool_call', async (call, ctx) => {
		if (call.name !== 'run_command') return;
		const command = svarness.helpers.text(call.input.command);

		if (
			command.startsWith('rm ') &&
			!(await ctx.ui.confirm('Run it?', command))
		)
			return { block: true, reason: 'The user declined.' };
	});
}
```

`/extensions` lists what loaded and what failed, with the reason. Tool
names and theme names must each be unique, including the built-ins. A
file that fails to load leaves none of its tools, hooks or themes
installed, and the other files still load. `/reload` picks up changes.

An extension of your own cannot add slash commands or panels yet.

### Register a theme

Ask the harness to make a theme, or write an extension yourself:

```ts
// ~/.config/svarness/extensions/desk.ts
import type { ExtensionApi } from 'svarness';

export default function (svarness: ExtensionApi) {
	svarness.register_theme({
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

Run `/reload` in the terminal, then pick `Desk` in `/theme` on either
screen. Only `name` is required. Omitted fields come from `base`, a
built-in theme (`Midnight` by default). Colours are `#RRGGBB`.

`styles` uses the same token names as `syntax`. Each token can set
`bold` and `italic` independently on both screens. In the browser
twin, `typography` can override the local font family, weight (1
to 1000) or ligatures independently. If `family` is omitted or
unavailable, the browser uses its monospace font. Set `ligatures` to
`false` to disable ligatures. Otherwise the font's
[default ligatures](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/font-variant-ligatures)
apply. The terminal emulator chooses its own font and ligatures. The
font's italic face determines whether italic text looks cursive.

See `ExtensionTheme` in
[api.ts](../apps/terminal/src/extensions/user/api.ts) and the
[theme validator](../packages/app/src/settings/registered-theme.ts).

### Ask the agent to change one

Say "fix this guardrail" or "amend this coding preference". The system
prompt names the folders extensions load from and the file of each one
that loaded or failed
([packages/model/src/extensions-prompt.ts](../packages/model/src/extensions-prompt.ts)),
so the agent finds the file and changes it with `edit_file` or
`write_file`; those write any path the process may, the extension
folder included. There is no approval step for that write beyond your
edit mode.

- A line under the composer names the file that changed.
- The running session keeps the version it loaded. `/reload` applies
  the change, as it rebuilds the whole app and is yours to run.
- The agent's tool result says whether the edited file still loads,
  and the error when it does not.
- A call an extension blocks comes back to the agent with the
  extension's file in the reason. The agent says which extension
  blocked it and asks, rather than editing the file to get past it;
  that part is an instruction in the prompt, not something svarness
  enforces.
- An agent that works in a sandbox is not told about extensions, as
  they are files on your machine.

## Boundaries

Files outside an extension folder reach it only through its
`extensions/index.ts`, and extensions do not import each other. This
holds for both `apps/terminal/src/extensions/` and
`apps/web/src/client/extensions/`. `pnpm run check` reports any other
import ([tools/checks/extensions.ts](../tools/checks/extensions.ts)).

## Parity with the browser twin

[apps/terminal/src/commands/parity.test.ts](../apps/terminal/src/commands/parity.test.ts)
fails when:

- an extension with a `web.part` has no page half with the same id
  (the `id:` in its `index.ts`) in `apps/web/src/client/extensions/`,
  or a page half has no terminal extension;
- a core command in `core_commands`
  ([packages/app/src/commands/commands.ts](../packages/app/src/commands/commands.ts))
  has no `web` field. It is a web action name from
  [apps/web/src/wire/index.ts](../apps/web/src/wire/index.ts)
  (`action_names`), a page route (`{ route }`), or
  `{ terminal_only: reason }`.

The test lives in the terminal app because the apps cannot import each
other and the terminal app is the one that can load both lists. Keys
are not checked.

## Not covered yet

Extensions have no settings of their own in F2; the Sandbox and MCP
servers panels are built into the settings panel
([apps/terminal/src/settings/panel.svelte](../apps/terminal/src/settings/panel.svelte)).
Your own extensions (above) cannot add slash commands or panels.
