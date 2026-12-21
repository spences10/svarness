---
title: Extension guide
description:
  Install official or community extensions, or write a custom
  extension for yourself or your team.
---

# Extension guide

Extensions run with your user account’s access. Review the code before
loading an extension.

## Ask svarness to build an extension

In a live session, describe what the command should do and where you
want to use it. For example:

> Build a /review command for this project. List the files staged for
> the next commit. Show me the code before I load it.

1. Review the file in
   [your project’s extensions folder](#load-an-extension-automatically).
   Project extensions load in a [trusted workspace](trust.md).
2. Run `/reload`, then `/extensions` to check for errors.
3. Try `/review`. Ask for changes in the same chat and reload after
   each edit.

To write the code yourself, start with
[a working example](#write-a-custom-extension) or
[add a command and a setting](#add-a-command-and-an-f2-setting). For
ready-made tools,
[browse the official extensions](#official-extensions).

## Official extensions

The svarness team maintains the packages below. Install them
separately from the CLI. In live chat, ask for what you need:

> I want two agents to review a change and send findings to each
> other. Install the extension I need for this project only.

Use Agents for direct messages. Add Collaboration if you want a shared
room where you can follow the discussion and join in.

| Extension                        | npm package                                    | Ask svarness in chat                                              | After loading                                                                          |
| -------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Agents](agents.md)              | `@svarness/agents`                             | Install Agents so background agents can message each other.       | Ask for a second reviewer, then open `/agents` to follow its work.                     |
| [Collaboration](agents.md#rooms) | `@svarness/collaboration` + `@svarness/agents` | Install Collaboration and Agents so I can join a shared room.     | Open `/room review` and use `/room invite` to bring agents and live sessions together. |
| [Talk](talk.md)                  | `@svarness/talk`                               | Install Talk so I can dictate messages.                           | Run `/talk setup` to choose dictation or native audio, then hold Space to record.      |
| [Ask User](ask-user.md)          | `@svarness/ask-user-tool`                      | Install Ask User so the model can offer me choices in chat.       | Ask for two ways to solve a problem and pick one from a list.                          |
| [Language servers](lsp.md)       | `@svarness/lsp`                                | Install LSP so I can find definitions and check edits for errors. | Set up a language server for your language, then ask where a symbol is used.           |
| [MCP](mcp.md)                    | `@svarness/mcp`                                | Install MCP so my agent can use tools from my servers.            | Configure a server in `mcp.json` and check its status with `/mcp`.                     |
| [Sandboxes](sandboxes.md)        | `@svarness/sandbox` + `@svarness/agents`       | Install Sandboxes and Agents so agents can work remotely.         | Check Docker Cloud or Daytona with `/sandbox`. Remote runs can cost money.             |
| [Workflows](workflows.md)        | `@svarness/workflows`                          | Install Workflows so I can replay tasks and compare models.       | Run `/eval help` to see how to save a task. Live trials can cost money.                |

By default, packages load in every workspace. Ask for “this project
only” to install them in a [trusted project](trust.md) instead. The
offline demo does not load extensions.

After installation, run `/reload` in the open session, then
`/extensions` to check what loaded and see any errors.

## Install an npm extension

You can also run the commands yourself in a shell. For example, to
install Agents and Collaboration for this project only:

```sh
svarness install npm:@svarness/agents --project
svarness install npm:@svarness/collaboration --project
svarness list --project
```

If you use npx, replace `svarness` with `npx svarness@latest`. To
update or remove a package, use
`svarness update npm:@svarness/collaboration --project` or
`svarness remove npm:@svarness/collaboration --project`.

- Omit `--project` to manage personal packages. `--workspace DIR`
  chooses a different workspace. Run `/reload` to apply changes in an
  open session.
- `svarness install npm:@svarness/agents@0.2.0` pins an exact version.
  `svarness update` updates all unpinned packages in that scope.
  Reinstall without a version to unpin. No downloads happen at
  startup.
- [Install and update](../packages/app/src/extensions/npm.ts) need
  `npm` on your path. npm applies your configured release-age policy.
  svarness skips lifecycle scripts and adds no waiting period.
- Each package gets an isolated npm directory under
  `extension-packages/` in the
  [personal config folder](#load-an-extension-automatically) or
  `.svarness/`. The
  [installer](../packages/app/src/extensions/packages.ts) doesn't edit
  your project's dependencies. Keep `.svarness/extension-packages/`
  out of version control.
- F2 → Extensions lists the package version and scope. Each entry
  keeps its switch, settings and secrets across updates as long as its
  package name, scope and relative path stay the same.

### Upgrade or roll back

The CLI and extensions ship separately. Upgrading the CLI keeps your
installed packages. If you're coming from a CLI with bundled
extensions, [install the ones you use](#official-extensions).

1. Record `svarness --version`, `svarness list` and
   `svarness list --project`. Check the
   [CLI release notes](https://github.com/spences10/svarness/blob/main/apps/terminal/CHANGELOG.md)
   for API changes. The
   [installer](../packages/app/src/extensions/package/store.ts) checks
   package names, versions and entry files, not API compatibility.
2. Back up [room history](agents.md#return-to-a-room). Update the CLI
   and the extensions you use together. Restart and check
   `/extensions`. For your own code, see
   [Migrate an extension](#migrate-an-extension).
3. To roll back, reinstall the recorded versions in their original
   scopes and run the matching CLI, for example `npx svarness@0.16.0`.
   Reinstalling code does not reverse a data migration.

## Community extensions

Other developers can publish extensions on npm using the same
[package format](#publish-an-npm-extension). Check the publisher and
review the source before installing. Use the
[same install command](#install-an-npm-extension) with the full npm
package name.

## Write a custom extension

Write an extension in JavaScript or TypeScript. For the exact
signatures in the running version, ask the agent to read `harness-api`
with `svarness_docs`. It returns the
[public API](../packages/domain/src/harness-api/index.ts) and the
types it references. No package download or source checkout is needed.
A user extension describes its UI with data and callbacks. The
terminal renders it. Use an [interactive view](#interactive-views) for
a custom layout and keyboard controls without importing Svelte or
OpenTUI.

### Ask before a shell command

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
[Extension examples](https://svarness.com/docs/extension-examples).

### Editor types outside a project

If your editor can't find `svarness` in a
[personal extension](#load-an-extension-automatically), add a
`tsconfig.json` beside the file. For a global npm install, run
`npm root -g` and replace `/path/to/node_modules` below with its
output.

```json
{
	"compilerOptions": {
		"module": "NodeNext",
		"paths": {
			"svarness": [
				"/path/to/node_modules/svarness/dist/extension.d.ts"
			]
		}
	}
}
```

Go to Definition on `HarnessApi` in the example above to check the
mapping. It points TypeScript at the
[CLI declarations](../apps/terminal/package.json) without changing how
Node loads the extension.

## Publish an npm extension

Ship JavaScript. For TypeScript, use `import type` from `svarness` as
above and compile before publishing. Each entry must default-export a
setup function. In your package's `package.json`, list its entry
files:

```json
{
	"name": "@example/review",
	"version": "1.0.0",
	"type": "module",
	"keywords": ["svarness-extension"],
	"files": ["dist"],
	"svarness": {
		"extensions": ["./dist/index.js"]
	}
}
```

The [loader](../packages/app/src/extensions/package/store.ts) reads
`svarness.extensions`, not `main` or the optional keyword. Use one or
more distinct `.js`, `.mjs` or `.cjs` files inside the package. Test
with `svarness -e ./dist/index.js` and check `npm pack --dry-run`
includes every entry and its imports before publishing to npm.

## Ship skills with an extension

Call `api.register_skills` during setup, once per directory:

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.register_skills('./skills');
}
```

The [path](../packages/app/src/extensions/registrations.ts) can be
absolute or relative to the extension entry file. For `dist/index.js`
above, include `dist/skills/review/SKILL.md` in the package. For a
loose `review/index.ts`, put it in `review/skills/review/SKILL.md`.

The [registry](../packages/app/src/extensions/registry.ts) adds the
directory only when the enabled extension loads successfully. Run
`/reload` after changing the registration, then check `/skills`. See
[Skills](skills.md) for the file format and discovery rules.

## Load an extension automatically

- _Every project:_ put the file in `~/.config/svarness/extensions/`,
  or `$XDG_CONFIG_HOME/svarness/extensions/` if set.
- _One project:_ use `.svarness/extensions/` in the workspace. These
  files load only with [project trust](trust.md). An explicit `-e`
  loads the named file independently of that decision.

Use `.ts`, `.mts`, `.js` or `.mjs`, or a folder with
`svarness.extensions` in `package.json`, `index.ts` or `index.js`.
Export a function as the default. Node removes the `import type` line
above, so the example needs no build or local install. Setup can be
async. `api.cwd` is the workspace folder. `api.config_dir` is the
active svarness configuration folder. For persistent state outside the
project, use a file of your own under that folder. Use `ctx.secrets`
for credentials, not `auth.json`.

For an existing private configuration format,
`api.helpers.private_file(path)` returns a handle with `path`,
`read()`, `write(text)` and `update(change)`. The
[credential file checks](../packages/model/src/access/auth-file.ts)
set the file to 0600 and directory to 0700 on POSIX. Reading a missing
file creates an empty JSON object. Writes replace the file atomically.
For a read-modify-write, `update` holds the writer lock while the
synchronous callback reads the current text and returns its
replacement. Throw to leave the previous text in place.

For a JSON file directly under `api.config_dir`, declare string fields
to mask in logs. For example,
`api.helpers.private_file(path, { redact: [['accounts', '*', 'token']] })`
selects each account’s token. The
[host](../packages/app/src/extensions/private/redactions.ts) stores
field paths, not secret values, in `.extension-redactions.json`. It
reads the current values even when the extension is disabled or
removed. Keep the declarations with the file when backing up
configuration.

## Turn extensions on or off

Run `/extensions` to see current and pending switches, loaded files
and errors. In [F2 → Extensions](settings.md#extensions), choose a
package or a file. Files, including package folder entries and files
named with `-e`, use their absolute path. Switching a file on does not
grant trust to its project.

Run `/reload` to apply pending changes in the same session. Disabled
files are not imported. A renamed file gets its own switch.

## Change or troubleshoot an extension

- Edit the file or ask the model to amend it. After a file-tool edit,
  svarness tries loading the enabled extension to report errors. The
  running version stays active until `/reload`.
- Use `api.on('ready', handler)` for work that needs the terminal. The
  handler receives `ctx` once after setup and mounting, not during
  edit checks.
- Use `api.on('dispose', cleanup)` to release resources on unload,
  after an edit check or if setup fails. Cleanup runs even when
  another cleanup throws. Unload does not wait for promises.
- Tool, command and theme names must each be unique, including
  built-ins. If setup fails, the file registers nothing. Other files
  still load. Check `/extensions` for the error.
- If a call is blocked, the model receives the extension's file name.
  The [prompt](../packages/model/src/prompt/extensions.ts) tells it to
  ask rather than edit the rule to get around it. This is an
  instruction, not a security boundary.

## Send events between extensions

Use `api.events` to exchange JSON values between extensions in the
same runtime. Topics are separate from built-in `api.on` hooks. Each
listener receives its own deep copy.

```ts
// In one extension's setup:
const unsubscribe = api.events.on('build:done', (data) => {
	if (typeof data === 'string') api.notify(data);
});

// In another extension's command:
api.events.emit('build:done', 'Tests passed');
```

The [event bus](../packages/app/src/extensions/event-bus.ts) delivers
only after both extensions finish setup. It does not replay events or
wait for async handlers. Handler errors are reported without stopping
other listeners.

Subscriptions survive `/new` in the same host. They end when you call
`unsubscribe()` or the extension unloads, including on `/reload`.
Failed setup also removes subscriptions.

## Share values between extensions

Call `api.provide(key, value)` during setup. The
[registry](../packages/app/src/extensions/registrations.ts) publishes
values from successful setups and withdraws them on unload.
`api.provided(key)` returns a read-only array of unknown values in
load order. Read it in `ready` or later to include extensions loaded
after yours. Unlike [events](#send-events-between-extensions), values
are not copied and can contain functions.

```ts
// One extension, during setup:
api.provide('notes.source', { name: 'inbox', read: () => ['One'] });

// Another extension, in a command:
for (const source of api.provided('notes.source')) {
	if (
		source &&
		typeof source === 'object' &&
		'read' in source &&
		typeof source.read === 'function'
	) {
		const notes: unknown = source.read();
		if (Array.isArray(notes)) api.notify(notes.length + ' notes');
	}
}
```

The host gives no key special meaning. The consumer checks the shape
and decides how to handle missing or duplicate entries. For example,
[Sandboxes](#add-a-sandbox-provider) checks provider IDs.

## Migrate an extension

Type-check against the target CLI's
[public types](#editor-types-outside-a-project). Update code that
expects the host to start a feature provider:

- Register commands, settings and tools directly in setup. For tools
  that depend on the current session, use a
  [tool source](#update-tools-when-project-trust-changes).
- To use another extension's tools, replace agent, peer and workflow
  session clients with [`session.call_tool`](#call-an-extension-tool).
  For direct integration, agree on a key and validate the value as
  [shown above](#share-values-between-extensions).
- To run your own team, create
  [child conversations](#child-conversations). Use a
  [workspace adapter](#workspace-adapters) for remote tools. Register
  [mentions and notices](#mentions-and-notices) separately.
- Register replay tools with `api.register_tool`. Parse save arguments
  in your command and select the turn with `session.turns()`. See
  [turns and replay](#turns-and-replay).
- For grouped F2 fields, call `api.register_settings_group` directly.
  For a foldable diagnostics report, pass a summary and warnings to
  [`api.helpers.change_report`](#handle-tools-and-results).

## Add a command and an F2 setting

This file adds `/where`. Change _Show folder_ in F2 → Extensions and
run `/where` again. The function returned by `register_setting` reads
the current value without a reload.

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	const formats = [
		{ value: 'full', label: 'Full path' },
		{ value: 'short', label: 'Name only' },
	];
	const show = api.register_setting({
		key: 'folder',
		label: 'Show folder',
		hint: 'How /where shows the workspace.',
		options: formats,
		default: 'full',
	});
	api.register_command({
		name: 'where',
		description: 'Show the workspace folder',
		get_argument_completions(prefix) {
			return formats.flatMap(({ value, label }) =>
				value.startsWith(prefix) && value !== prefix
					? [{ id: value, label }]
					: [],
			);
		},
		run(args) {
			if ((args || show()) === 'full') return api.cwd;
			return api.cwd.split('/').pop() || api.cwd;
		},
	});
}
```

- `register_setting` saves values by extension identity (file path or
  installed package entry) and `key`. Keys must be unique within an
  extension. For choices, option values must be distinct and include
  `default`.
- Call `api.register_command` during setup with the name without `/`.
  `run(args, ctx)` gets the arguments as text. Return a string, a
  [command report](#command-reports) or nothing. `takes_args: true`
  puts the command in the composer for you to finish. `changes: true`
  [queues it](queue.md#commands-during-a-reply) until the current
  reply ends.
- Type `/where sh` and press Tab to insert `short`. The optional
  `get_argument_completions(prefix, context)` receives the full
  argument text and returns matches synchronously. The picker shows
  `label` and an optional `description`. Tab or Enter replaces the
  argument text with `id`. Return `[]` for no matches or a finished
  argument.
- The optional second argument supplies
  `context.saved_conversations()`. Combine the
  [saved IDs and names](../packages/domain/src/harness-api/index.ts)
  with your own live entries for completions.
- `ctx.after_command(callback)` runs after the command returns and the
  terminal clears the unchanged command text. For example, use
  `ctx.after_command(() => ctx.ui.resume_conversation(id))` to open a
  saved conversation.

### Command reports

Return a [CommandReport](../packages/domain/src/command/report.ts) to
show grouped results above the composer. Numbers align in columns.
Click a collapsed section title to show its rows. Actions are hints,
not buttons. The [terminal renderer](../packages/ui/src/report.svelte)
uses the current theme.

```ts
api.register_command({
	name: 'checks',
	description: 'Show check results',
	run: () => ({
		title: 'Checks',
		summary: '1 passed',
		sections: [
			{
				title: 'Results',
				rows: [{ label: 'Build', value: 'Passed', tone: 'success' }],
			},
		],
		actions: [
			{ command: '!pnpm run build', description: 'Run again' },
		],
	}),
});
```

### Editable text and numbers

Use `kind` instead of `options` for an input. In F2 → Extensions,
press Enter to edit, Enter to save or Esc to cancel. The editor trims
surrounding whitespace. Text can be empty; numbers must be finite.

```ts
const images = api.register_setting({
	kind: 'text',
	key: 'images',
	label: 'Images',
	hint: 'Comma-separated provider=image pairs.',
	placeholder: 'none',
	default: '',
});
const limit = api.register_setting({
	kind: 'number',
	key: 'limit',
	label: 'Jobs at once',
	hint: 'How many jobs can run at once.',
	default: 2,
	validate: (n) =>
		Number.isSafeInteger(n) && n > 0
			? undefined
			: 'Enter a positive integer.',
});
```

`images()` returns a string and `limit()` a number. Both inputs accept
an optional `placeholder` and a synchronous `validate(value)`. Return
`undefined` to accept the value or an error message to keep the editor
open without saving. An invalid default fails registration. If a saved
value fails validation, the
[settings reader](../packages/app/src/settings/extension/choices.svelte.ts)
uses the default without overwriting the saved value.

## Live settings groups

Call `api.register_settings_group(group)` during setup to add a panel
under F2 → Extensions. Supply a `key` unique within the extension, a
`label`, a `hint` and `empty` text. Set `group` on a registered
choice, text or number field to that key. F2 finds the field by label
both inside the group and from the main search.

The [host](../packages/app/src/settings/extension/settings.svelte.ts)
calls `subscribe(publish)` after setup. Call `publish(toggles, lines)`
with the full list of toggles and optional report lines. Use
`publish([], lines)` for a report with only editable fields. Return an
unsubscribe function for unload.

The group's optional `on_change(key)` runs once after a field's value
changes and saves. Read the new values with the functions returned by
`register_setting`. Failed validation leaves the report unchanged.

```ts
const prefix = api.register_setting({
	group: 'notes',
	key: 'prefix',
	kind: 'text',
	label: 'Note prefix',
	hint: 'Text before each note.',
	default: '',
});
let refresh: (() => void) | undefined;
api.register_settings_group({
	key: 'notes',
	label: 'Notes',
	hint: 'Note display.',
	empty: 'No notes',
	subscribe(publish) {
		refresh = () => publish([], [`Preview: ${prefix()}Example`]);
		refresh();

		return () => {
			refresh = undefined;
		};
	},
	on_change: () => refresh?.(),
});
```

Moving a field into a group keeps its saved value if the extension
identity and field key stay the same. The
[settings reader](../packages/app/src/settings/extension/choices.svelte.ts)
looks up only extension-scoped keys, and edits save only to that
extension's key.

Each toggle has a stable `key`, `label`, `hint`, `value` and a
`toggle()` function. Its optional `tone` is `muted`, `success`,
`warning` or `danger`. Enter or either arrow calls `toggle()`. The
extension saves the change and publishes new values. A thrown error
appears in the panel.

`await api.open_url(url)` uses the
[system opener](../packages/app/src/system.ts). It returns whether the
opener started, not whether sign-in succeeded.

## Ask a question

Commands, key handlers and hooks get `ctx`. Its `signal` aborts on
session change, unload or cancellation of the associated turn. These
prompts share the [question panel](ask-user.md#other-prompts):

- `await ctx.ui.confirm(question, detail)` returns true only for Yes.
  `detail` is optional.
- `await ctx.ui.select(question, options)` returns the chosen string.
  Use distinct, non-empty strings.
- `await ctx.ui.input(question)` returns typed text. Both `input` and
  `select` return `undefined` on dismissal or cancellation.
- `ctx.ui.notify(text)` shows a notice below the composer. Outside a
  handler use `api.notify(text)`.

### Forms

`await ctx.ui.form(questions)` accepts 1 to 8 required questions. Omit
`options` for a text field. For a choice, supply 1 to 30 options with
distinct labels. Typed answers are allowed by default. Set
`free_text: false` to restrict answers to the list or
`multi_select: true` to allow several picks. Both settings require
options.

This file adds `/count-messages`. Try answering the second question
first. The results still come back in question order.

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.register_command({
		name: 'count-messages',
		description: 'Count messages by role',
		async run(_args, ctx) {
			if (!ctx.session) return;
			const answers = await ctx.ui.form([
				{ question: 'Report title?' },
				{
					question: 'Which messages?',
					options: [{ label: 'user' }, { label: 'assistant' }],
					multi_select: true,
					free_text: false,
				},
			]);
			if (!answers) return;
			const roles = answers[1]!.picked;
			const messages = ctx.session.history();
			const rows = messages.filter((m) => roles.includes(m.role));

			return answers[0]!.text + ': ' + rows.length;
		},
	});
}
```

Even one question returns an array of `{ picked, text? }`. Each
`picked` holds labels, not indexes. Dismissal or cancellation returns
`undefined`, not partial answers. Invalid forms reject before opening.
[Forms](../packages/app/src/extensions/forms.ts) wait for a pending
question by default. Pass `{ queue: false }` as the second argument to
reject instead.

`api.helpers.form.parse(input)` checks a JSON array against the same
[form rules](../packages/app/src/extensions/forms.ts) without opening
a panel. It returns normalized `questions` or a `problem` message. The
helper exposes `max_questions`, `max_options` and `selection(answer)`
for the trimmed text and review label.

### Single-step panels

`await ctx.ui.panel(prompt, signal)` queues a panel with a `title` and
`kind`. Esc or cancellation returns `undefined`. Pass an optional
abort signal to close just this panel, even while queued.

- `pick` returns the chosen option's `id`, not its `label`.
- `input` and `secret` return text. `secret` masks it. Set `value` to
  prefill a field or `allow_empty: true` to accept blank input.
- `busy` shows progress until dismissed or cancelled. Closing it does
  not stop the work itself.

In a `pick` panel, type to
[filter labels](../packages/presentation/src/commands/picker.ts), move
with ↑ and ↓, and press Enter to select. An option's optional `search`
string adds filter terms without showing them in the list. Each
[panel](../apps/terminal/src/extensions/prompt.svelte) starts with a
fresh filter. For example, inside an async command handler:

```ts
const format = await ctx.ui.panel({
	kind: 'pick',
	title: 'Export format',
	options: [
		{ id: 'md', label: 'Markdown' },
		{ id: 'txt', label: 'Plain text' },
	],
});
if (format === undefined) return;
```

### Live feeds

Use `ctx.ui.panel` with `kind: 'feed'` for a changing list. On mount,
`subscribe(publish)` returns a cleanup function. Publish the complete
list of rows, each with a stable `id`, one-line `label` and full
`detail`. By default, Enter or a click expands a row. Esc goes back or
closes the panel.

Set `selectable: true` to choose a row instead. Enter or a click
closes the panel and returns the row's `id`. The highlight follows
that ID as rows move or change labels. If the row disappears, the
first remaining row is highlighted. An empty list has nothing to
choose.

Esc from the list, cancellation and `publish()` without rows all
return `undefined`. Cleanup runs on unmount, including cancellation
and reload.

[Example](extension-examples.md#live-feed) ·
[Renderer](../apps/terminal/src/extensions/feed.svelte)

### Interactive views

Check for `ctx.ui.view` before opening a full-screen view. It is
available when the terminal is mounted. Like a panel,
`await ctx.ui.view(spec, signal)` waits its turn, takes focus without
editing the chat draft and resolves on close. The optional signal can
cancel a queued or open view.

- Supply a `title` and a synchronous `render(view)` that returns a
  [node tree](../packages/domain/src/harness-api/view.ts). Use
  `view.width` and `view.height` for the space inside the frame in
  terminal cells. The host renders again on resize. Use `grow: 1` to
  fill remaining space, or size a node in cells or percentages.
- Set `frame: false` on the view to use the entire terminal without
  the title, Esc hint or outer border. Esc still works. Rows, columns
  and boxes have no border by default. Use `border: true` for all
  sides or `border: ['right']` for a single separator.
- Set `tab_title` on the view for a temporary terminal tab label. A
  getter can return the current selection on each refresh. This does
  not rename the session or override the
  [tab title setting](settings.md).
- In a view action, use `await view.panel?.(prompt)` to open a
  [panel](#single-step-panels) over the view. Esc dismisses the panel
  and restores focus. Closing the view cancels open and queued panels
  belonging to it. A top-level `ctx.ui.panel()` waits for the view to
  close instead.
- Set `follow: true` on a scroll area to start at the bottom and
  follow new entries. Scrolling up pauses following. Return to the
  bottom with End while the scroll area has focus to resume.
- Give controls unique, stable `id`s. With the same parent and ID,
  reordering siblings preserves input drafts and scroll positions.
  Without an ID, identity follows position. A button with
  `selected: true` stays highlighted when focus moves elsewhere.
- Inputs manage their own drafts unless you supply a `value` and
  update it in `on_input(text)`. Set `multiline: true` for a growing
  editor with Shift+Enter for newlines. Its optional `title` and
  `tone` label and colour the border. The editor never sends text to
  the model.
- Use a [view node](#rich-replies) to display a restricted template
  with JSON data or replay a generated view.
- Use a [section](#expandable-sections) to group controls under a
  header that opens and closes.
- Tab and Shift+Tab move between section headers, buttons, inputs,
  composers and scroll areas. Click or press Enter on a button to call
  `on_press()`. Enter in an input calls `on_submit(text)`. Actions
  redraw the view, including when an async action finishes.
- `on_key(key, view)` gets the first chance to handle a key. Return
  `true` to consume it and redraw. Read `view.focused` or call
  `view.focus(id)` to move focus. Esc closes the view unless handled.
- Subscribe to external updates in `mount(view)` and return a cleanup
  function. Call `view.refresh()` when data changes. Closing with
  `view.close()`, cancellation, session switch or unload aborts
  `view.signal` and unmounts the view.

[Counter](extension-examples.md#interactive-view) ·
[Multiline notes](extension-examples.md#multiline-notes) ·
[Renderer](../apps/terminal/src/extensions/view.svelte)

### Rich replies

A `view` node takes a `name`, a [restricted template](views.md) and
JSON `data`. The terminal uses the
[chat renderer](../apps/terminal/src/directives/view/host.svelte). It
never runs the original data-gathering script. An invalid template or
oversized snapshot shows a warning in place of that view.

```ts
await ctx.ui.view?.({
	title: 'Palette',
	render: () => ({
		type: 'view',
		name: 'Sunset',
		template:
			'<Text><Span fg={data.sky} bg={data.lake}>▀▀▀▀</Span></Text>',
		data: { sky: '#ff973e', lake: '#014ab8' },
	}),
});
```

For assistant replies containing generated views, `parts` holds
Markdown and view nodes in display order. Read it on `child.report`,
entries in `child.transcript`, or messages from
`session.history({ structured: true })`. These are
[masked copies](../packages/app/src/extensions/reply.ts) without
scripts, hidden thinking or tool inputs. The data can include fields
the template doesn't display. Use `text` as a fallback rather than
rendering both.

```ts
const reply = ctx.session
	?.history({ structured: true })
	.findLast((message) => message.role === 'assistant');
if (reply) {
	await ctx.ui.view?.({
		title: 'Last reply',
		render: () => ({
			type: 'scroll',
			children: reply.parts ?? [
				{ type: 'markdown', content: reply.text },
			],
		}),
	});
}
```

### Expandable sections

Keep `open` in the extension and update it in `on_toggle`. Click the
header or focus it and press Enter or Space. Supply the children in
both states so the terminal can animate the closing rows. Tab skips
closed sections' contents. If the focused control is inside a section
that closes, focus returns to the header. Keep editable drafts in the
extension with `value` and `on_input` to restore them after reopening.

The [renderer](../apps/terminal/src/primitives/view-tree.svelte) uses
the same expansion as chat. Initial rendering and content refreshes
don't animate. F2 → Reduce motion makes toggles immediate.

```ts
let open = false;
await ctx.ui.view?.({
	title: 'Review',
	render: () => ({
		type: 'section',
		id: 'checks',
		label: 'Checks',
		open,
		on_toggle(next) {
			open = next;
		},
		children: [
			{ type: 'text', content: 'Build passed' },
			{ type: 'text', content: 'Tests passed' },
		],
	}),
});
```

### Reuse the composer in a view

Return a [composer node](../packages/domain/src/harness-api/view.ts)
from `render` for the same growing editor as chat. Each field has its
own draft. Supply `value` and `on_input(text)` to keep drafts when
switching between documents. The
[notes example](extension-examples.md#multiline-notes) shows how to
clear a controlled draft after saving.

- Enter calls `on_submit(text, images)`. Shift+Enter adds a line. Set
  `submit_key: 'ctrl+enter'` for plain Enter to add a line instead.
  The host never runs commands or sends this text to chat.
- Pass `history` oldest first. Up and Down browse these entries only
  at the first and last visual rows. The optional `on_recall(index)`
  receives the original array index, or `undefined` when restoring the
  draft. Use it to restore metadata such as a selected recipient.
- Return a title, a replacement `start` and picker `options` from
  `get_completions(text, caret)`. Up and Down select a match. Tab or
  Enter replaces text from `start` to `end` (default: the caret) with
  its `id`. Offsets count UTF-16 units. Esc dismisses the picker. The
  result can include `on_complete(id)`. Both completion and recall
  callbacks run before `on_input`, even when the text stays the same
  and there is no input event.
- Set `files: true` for the workspace file picker after `@` when there
  are no custom matches. File references remain text. While that
  picker is open, Ctrl+G previews files before the view handles
  navigation.
- Set `images: true` to resolve local image paths on submit. Valid
  paths become numbered markers with corresponding base64 images.
  Otherwise the callback receives the original text and an empty list.
- In `on_key` use `view.composer` to read or edit the focused field.
  To let [extension key handlers](#edit-the-composer-and-handle-keys)
  such as dictation use that field as `ctx.composer`, set
  `extension_keys: true`. The view's own key handler still runs first.

## Observe session changes

Subscribe with `api.on('session_start', handler)` and
`api.on('session_end', handler)`. Both receive a snapshot with `id`,
`workspace`, `reason` and `signal`, not a command context. Neither
needs Agents.

- Start runs once for the current session when the extension is ready,
  including a late subscription, then on each switch. The reason is
  `new`, `resume` or `branch`.
- End runs with the same ID and an aborted signal before the next
  start (`switch`) or on unload or shutdown (`dispose`).
- The [event dispatcher](../packages/app/src/extensions/lifecycle.ts)
  calls handlers without waiting for promises. Use the start signal to
  cancel work when the session ends.

## Use the current session

A slash command can read `ctx.session`. In a tool's `run` method or a
`session_start` handler, pass its signal to `api.session(signal)`.
Both return an optional
[session handle](../packages/domain/src/harness-api/session.ts). Check
for `undefined` and get a new handle when the session changes.

`id()` reads the session ID. `identity()` returns the live session's
ID, name and workspace. Use `title()` and `rename(title)` for its
title. `model()` reads the current selection. `history()` returns a
snapshot of masked user and assistant text, without attachments or
hidden thinking. Pass `{ structured: true }` for
[rich replies](#rich-replies).

`await ctx.session.models()` returns a read-only snapshot of chat
models from
[configured providers](../packages/model/src/access/index.ts). Each
has `provider`, `id`, `name`, supported `thinking` levels and, when
known, `context_window` in tokens. It returns no credentials or
account details and does not send a model request.

### Classify data

`ctx.session.classify` sends the supplied JSON state and questions to
the [classifier selected in F2](settings.md#model), not the chat
model. The [host](../packages/model/src/access/classifier.ts) handles
credentials and records usage as a side request. It returns answers by
question name, or `undefined` if the classifier is off, unavailable or
cancelled. Pass an optional `signal` to cancel just this call.
Switching sessions or unloading cancels it too.

```ts
const answers = await ctx.session?.classify({
	state: { subject: 'How do I run the tests?' },
	questions: {
		help: {
			type: 'bool',
			instructions: 'Is the sender asking for help?',
			criteria: { true: 'Requests help', false: 'Only shares news' },
		},
	},
});
if (answers?.help?.type === 'bool')
	return String(answers.help.probability);
```

For `choice`, map labels to descriptions in `criteria`. For `score`,
supply a list of criteria. See the
[question and answer types](../packages/domain/src/harness-api/session.ts).

### Call an extension tool

[`session.call_tool(name, input?, options?)`](../packages/app/src/extensions/session.ts)
looks up an extension tool on each call. It returns result text, not a
parsed object. Built-in tools are unavailable. The tool's optional
`check_command(input)` can reject the call before dispatch. Tool hooks
still run on dispatched calls. An unavailable, blocked or failed call
rejects, and switching sessions cancels the call.

For example, install [Workflows](workflows.md) and load this extension
to add `/inspect-replay`:

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.register_command({
		name: 'inspect-replay',
		description: 'Inspect saved cases without running trials',
		async run(_, { session }) {
			if (!session) return 'No active session.';
			return session.call_tool('workflow', { action: 'inspect' });
		},
	});
}
```

Pass `{ structured: true }` as the third argument when you need the
full text of a structured result. Parse and validate it yourself, as
[Agents](https://github.com/spences10/svarness/blob/main/extensions/agents/src/messaging.ts)
does for peer discovery.

### Read session usage

`ctx.session.usage()` returns a frozen snapshot of the current
session’s [totals](../packages/domain/src/usage.ts): turns, model
requests, tool calls and errors, input, output and cache-read tokens,
`cost_usd` and `duration_ms`. It uses the same
[summary as /usage](../packages/app/src/session/trace.ts), including
agent totals. Side requests contribute tokens and cost. Reading usage
makes no model request. Switching sessions invalidates the handle.

## Child conversations

`api.conversations()` returns a
[scope](../packages/domain/src/harness-api/conversations.ts) for this
extension and the current parent conversation, or `undefined`. It is
not a roster of another extension's children.

- `scope.create(spec, tools?, ports?, bind?)` queues the task. Supply
  `name` and `task` in `spec`. Its optional `tools` selects tool
  groups; the second argument adds extension tools.
- Your extension schedules `child.run()` for queued work. Read
  `child.status`, `child.report` and `child.error` after a turn. Send
  follow-ups with `child.deliver(text, mail?, receipt?, display?)`.
  See [message display](#mentions-and-notices). Call `child.finish()`
  when done or `child.stop()` to interrupt.
- For nested work, `bind` receives a scope rooted at the child. Return
  its tools and an async `dispose()`. The
  [host](../packages/app/src/agent/host.svelte.ts) drains the nested
  conversations before `child.closed` resolves. If you supplied a
  [workspace](#workspace-adapters), close it after that promise
  settles.
- Use `ctx.ui.view_conversation({ child, send, back })` to show the
  child and `ctx.ui.view_conversation()` to leave. For saved sessions,
  use `ctx.ui.saved_conversations()`, `ctx.ui.parent_conversation()`
  and `ctx.ui.resume_conversation(id)`.

[Agents](https://github.com/spences10/svarness/blob/main/extensions/agents/src/extension.ts)
registers a tool source for its team and peer inbox. It listens for
`user_sent` to update the roster and `session_end` to detach the team.

## Mentions and notices

Call `api.register_mentions(provider)` during setup. Supply picker
titles, a command prefix and an async `targets(scoped, signal)`. Each
[target](../packages/domain/src/peer-mail.ts) supplies a command or a
`send(body)` function. A command target after prose stays inline until
submission; at the start, completion inserts the command prefix. Call
the returned function with indicator text for the current session, or
without text to clear it.

Register readers for a clickable footer item (`api.register_footer`),
a text notice (`api.register_notice`) or a usage detail for a name
(`api.register_usage_detail`). Call `api.invalidate()` when a dynamic
contribution changes. Each
[notice](../packages/ui/src/extension-notice.svelte) shows its first
line. Click it to reveal any remaining lines as plain text.

Use `session.enqueue(text, receipt?, display?)` for a steering
message. The model receives `text`. An optional
[display](../packages/domain/src/harness-api/session.ts) with `sender`
and `body` gives the queue a preview and the transcript an expandable
message. Set `heading` to replace “Message from …”, `preview: true` to
append the first line, `expanded: true` to start open and `changes` to
show a change count. The same display works with `child.deliver` and
`inbox.deliver(mail, text, source?, receipt?, display?)`. Create the
[inbox](../packages/domain/src/harness-api/conversations.ts) with
`api.inbox<T>()` to keep typed mail alongside the text.

`session.record_delivery(channel, post, recipient, outcome)` records a
receipt, not a new message.

[Collaboration](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/messaging.ts)
checks the `agents.messaging` value supplied by Agents. It owns room
storage and imports saved records through
`session.legacy('collaboration', destination)`. This returns unknown
data. Retries need the same
[stored destination ID](https://github.com/spences10/svarness/blob/main/extensions/collaboration/src/handoff.ts).

## Turns and replay

The [session](../packages/app/src/extensions/session-records.ts)
provides data, not a replay runner:

- `turns()` returns the phase, optional title and one-based turn
  summaries with masked prompts and applied edit counts.
  `export_turn(turn)` returns a local handle, not prompt or file text.
- `trace()` and `model_history()` return recorded activity when
  available. Use `redact(text)` to mask text before displaying it.
- `can_write()` checks write access. `await allow_run(reason)` checks
  command access and project trust and returns a boolean.

[Workflows](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/extension.ts)
resolves the CLI's
[evaluation library](../packages/eval/src/library/index.ts) relative
to `api.runtime_url`. It registers `/eval`, `workflow` and
`workflow_advice` directly. The extension
[parses save arguments](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/capture.ts)
and
[passes the selected turn handle to the library](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/save.ts).
Its
[tool](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/tool.ts)
allows only `inspect`, `preview` and `verify` through
`session.call_tool`. Verification runs project checks and requires
[trust](trust.md).

## Edit the composer and handle keys

This file inserts text at the caret on F8 without sending a message.

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
	api.on('key', (key, ctx) => {
		if (key.name !== 'f8' || !ctx.composer) return;
		if (key.kind === 'press') ctx.composer.insert('Review: ');

		return true;
	});
}
```

- Commands and key handlers can use `ctx.composer` when the draft has
  focus. `text()` and `caret()` read it. `set(text, caret)` replaces
  it, defaulting to the end. Offsets count UTF-16 units, as in
  `String.slice`. A retained handle cannot edit a panel or an
  unfocused draft. `ctx.set_status(text)` supplies a composer title;
  clear it with `ctx.set_status('')`.
- A panel takes focus while open. To edit the draft after a slash
  command, use `ctx.after_command(() => ctx.composer?.insert(text))`.
  The [command handler](../apps/terminal/src/commands/flow.svelte.ts)
  clears the unchanged command first. Returning text from `run` shows
  a notice instead of editing the draft.
- Keys include `name`, `ctrl`, `meta`, `shift` and `kind`. Return
  `true` synchronously to consume a `press` or `repeat`. The first
  handler to claim it owns subsequent repeats and the `release`. Blur
  or unload clears ownership. Not all terminals report releases.
  Bundled handlers such as [Talk](talk.md) get first choice.
- `api.on('blur', handler)` runs when the composer or terminal loses
  focus and on unload. Use it to cancel a held key action.
- `ctx.composer?.meter()` replaces the cursor with a level bar while
  focused. If it returns a handle, call `update(level)` with a level
  from 0 to 7 and `stop()` to restore the cursor. Blur, cancellation
  or starting another meter stops it too.

See [draft access](../apps/terminal/src/extensions/composer.ts),
[meter](../apps/terminal/src/extensions/meter.ts) and
[key routing](../packages/app/src/extensions/keys.ts).

## Send native audio

In a command or key handler, check `ctx.audio` before recording. It's
available only in the focused, idle main chat with `gpt-6.3-astra` on
`openai` or `openai-codex`. The extension supplies the recording.
`await ctx.audio.send(wav, text)` starts a model turn, not dictation.
The text is optional.

Use a `Uint8Array` of mono 16 kHz 16-bit PCM WAV data with a 44-byte
header, at most 5 MiB including the header. The host rechecks focus,
conversation and destination before sending. Only this turn receives
the audio. History keeps `[Voice note]` and the supplied text, not the
bytes. See [audio checks](../packages/model/src/audio.ts) and
[conversation](../packages/core/src/conversation.svelte.ts).

svarness does not log the WAV. On `openai` (not Codex), avoid
`OPENAI_LOG=debug`: the
[OpenAI SDK](https://github.com/openai/openai-node/blob/v7.59.0/src/client.ts#L1979-L1997)
may log non-JSON error responses that echo request data.

## Save extension state

Use [`ctx.storage`](../packages/app/src/extensions/storage.ts) for
nonsecret JSON values. Calls are synchronous. `set(key, value)` saves
a copy, `get(key)` returns a fresh copy or `undefined` for a missing
key, and `delete(key)` removes it. A stored `null` stays `null`.

Keys belong to the loose file's absolute path or the installed
package's [entry identity](#install-an-npm-extension). Values persist
in the settings database, separate from F2 settings. Without a
database, values stay in memory for that host. Calls throw after
`ctx.signal` aborts.

## Store a secret

Use `await ctx.ui.secret(question)` for masked input, not `ui.input`
or a form field. Dismissal returns `undefined`. Storage is separate:
`ctx.secrets` provides async `set(name, value)`, `get(name)` and
`delete(name)`. `api.secrets` is the same store, for reading a key
during setup or outside a handler. A missing name returns `undefined`.
Names and values must be nonblank; values need at least
[8 characters](../packages/local/src/redact/known-values.ts).

[Storage](../packages/app/src/extensions/credentials.ts) is plaintext
in `extension-secrets.json` beside `auth.json`, mode 0600. The API
scopes names to a loose file's absolute path or an installed package's
[entry identity](#install-an-npm-extension). Renaming a file changes
its scope. This does not isolate code running as you. The
[log redactor](../packages/app/src/observe.ts) reads stored values.

## Mask runtime credentials in logs

For credentials held outside `ctx.secrets`, use
`const stop = api.register_redactions(() => [token])`. The
[log redactor](../packages/app/src/observe.ts) calls the reader
synchronously, without arguments, once per snapshot. Return current
values, not file paths. The [same value requirements](#store-a-secret)
apply. The host ignores reader errors without logging them.

Call `stop()` to unregister.
[Unloading](../packages/app/src/extensions/registry.ts) removes the
reader. This masks logs, not what the model receives.

## Handle tools and results

- `api.on('tool_call', handler)` runs before a tool, including a
  built-in. The first handler to return `{ block: true, reason }`
  stops the call.
- Each tool handler gets a fresh copy of `input`. Use `ctx.call_token`
  as a `WeakMap` key to match a call to its result. The frozen token
  is unique to that invocation, even for identical concurrent calls.
- `api.on('tool_result', handler)` receives the call's `name` and
  `input` plus `text` and `is_error`. Return `{ text }` to replace the
  result for the model. Each handler sees the previous one's text.
- `api.on('files_changed', handler)` runs after a turn applies file
  edits. Its first argument is `{ files }`, the changed paths. Return
  Markdown to append to the reply, or nothing. Shell commands don't
  report changed paths.
- Return `api.helpers.change_report({ summary, details, warnings })`
  for a [foldable report](../packages/core/src/change/report.ts).
  Compact activity shows the summary. Expand it to see optional detail
  text and a warning box for each string in `warnings`. All three
  fields are literal text, not Markdown. The helper returns a string
  that stays in history and model replay.
- `api.helpers.text(value)` returns a string or `''` for a non-string.
  `api.helpers.redact(text)` masks likely secrets.
  `await api.helpers.destructive(command, cwd)` gives a reason the
  command may destroy work Git can't restore, or `undefined`.
- `api.register_tool(tool)` takes a `name`, `description`, JSON Schema
  `parameters` and an async `run(args, signal, call_id)`. Set
  `checked: true` to have the
  [host](../packages/model/src/tools/checked.ts) validate each call
  against `parameters` before `run`, with the same coercion as
  built-in tools; a call that does not match gets an error result and
  `run` is not called. Type the tool as
  `ExtensionCheckedTool<typeof parameters>`, with `parameters` written
  `as const`, and `run` receives typed arguments. Without `checked`,
  check the arguments yourself. Return `{ text }` for the model,
  optionally with `is_error`, base64 `images` or
  [`shown` text](../packages/core/src/extra-tools.ts) for the reply.
  [Codemode](../packages/model/src/tools/extra.ts) can expose the tool
  to scripts too (`codemode: 'also'`) or only to scripts
  (`codemode: 'only'`). Set `inherit: false` to keep the tool out of
  child conversations in the same checkout.
- Set `expandable: true` on the tool to show a direct call’s result in
  an [expandable row](../packages/core/src/reply/telemetry.ts). The
  row masks and clips the text after result hooks. Set `label` for a
  short name on the row and in
  [tool reports](../packages/observability/src/queries.ts). Both
  options are independent of `shown`. The model, hooks and telemetry
  still use `name`. Tool totals use the name if labels conflict or
  vary in the selected range.
- `api.interactive` is false in print mode, including piped input. A
  tool source can return `[]` when it needs a live terminal.
- Inside `run`, `api.ui(signal)` gives the tool the same prompts as
  `ctx.ui`, tied to the call's cancellation signal. Get the
  [session](#use-the-current-session) separately with
  `api.session(signal)`.

### Update tools when project trust changes

`api.trusted()` is true only for a trusted workspace.
`api.request_trust(why)` requests a decision, not a grant. Read the
initial state and use `api.on('project_trust', handler)` for later
changes. The handler receives a boolean. Revoking trust does not
unload a running file; use `/reload` for that.

`api.register_tools(tools)` replaces the list set by `register_tool`
and `register_tools`, even after setup. Pass `[]` to withdraw that
list. A name clash rejects the whole update.

For tools that vary by turn, call
`api.register_tool_source(names, read)` during setup. It reserves the
names even when `read()` returns `[]`. Return a synchronous list of
tools using only those names, each at most once. If `read()` fails or
breaks these conditions, the
[registry](../packages/app/src/extensions/registered/tools.ts) skips
that source for this read and reports the error. `register_tools` does
not replace sources.

Each turn takes a snapshot, so recheck trust in `run` for actions that
depend on it.

## Add a sandbox provider

The [Sandboxes extension](sandboxes.md) reads
`api.provided('sandbox.provider')`. To contribute a provider, call
`api.provide('sandbox.provider', entry)` during setup. The
[entry contract](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/contracts.ts)
belongs to Sandboxes, not the CLI. Its `load()` returns a factory for
opening, listing, checking and deleting sandboxes.

[Sandboxes](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/providers/registered.ts)
validates each entry and skips invalid or duplicate IDs. Support
`open` or `none` networking and omit `key`. The provider implements
the isolation.

## Prepare a child process environment

Use `api.helpers.process_env(options)` to build a fresh environment
for `spawn` or `execFile`. It does not start a process or change
`process.env`. For example, to read the checkout in `api.cwd`:

```ts
import { spawn } from 'node:child_process';

const env = api.helpers.process_env({
	base: 'workspace',
	unset: ['DEBUG'],
	set: { LC_ALL: 'C' },
});
const child = spawn('git', ['status', '--short'], {
	cwd: api.cwd,
	env,
});
```

Choose `inherit` for a copy of the current environment, `empty` to
start with no variables, or `workspace` to remove inherited Git
checkout and index selectors from the copy. The
[environment builder](../packages/rules/src/paths.ts) preserves other
variables, including credentials and prompt settings. It removes the
exact names in `unset`, then applies `set`. For example, an explicit
`GIT_INDEX_FILE` in `set` selects your temporary index.

## Workspace adapters

Implement
[`WorkspaceAdapter`](../packages/domain/src/harness-api/workspace.ts)
to run a child conversation's file operations and commands in another
workspace. File methods receive absolute paths. Report filesystem
errors with codes such as `ENOENT`. For a write, compare the expected
contents and return `'stale'` if they changed.

Pass `api.helpers.workspace(adapter)` as the third argument to
`scope.create`. The
[helper](../packages/app/src/extensions/workspace.ts) connects path
resolution, paged reads, editing, shell commands, codemode and views.
For an existing local checkout, use `await scope.checkout?.(root)`
instead. Check for `undefined` before creating the child. Your
extension creates and cleans up the checkout.

[Sandboxes](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/registration.ts)
offers a `WorkspaceManager` under the key `workspace`. Agents reads
that value and calls `open(provider, name, files)`. The manager
decides whether to use the optional user file plan. It returns the
branch, workspace operations and `close()` to return changes. This
agreement between the two extensions is separate from the host's
adapter.

[Helpers](../packages/app/src/extensions/helpers.ts) include
`inside(path, root)` for resolved paths and `await git_identity(cwd)`
for a commit name, email, Git arguments and optional fallback note.
`fetch_no_idle_timeout(url, init)` sends HTTP or HTTPS with no idle
limit. It returns the response without following redirects. Pass
`init.signal` to cancel the request or response body.
`error_text(error)` returns the message of a thrown value and
`has_code(error, 'ENOENT')` tests an error's `code`.

## Register a theme

Save this file as `desk.mts` in your personal extension folder. Run
`/reload`, then choose `Desk` in `/theme`.

```ts
import type { HarnessApi } from 'svarness';

export default function (api: HarnessApi) {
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

Source: [extension folders](../packages/app/src/extensions/files.ts),
[loader](../packages/app/src/extensions/load.ts),
[handlers](../packages/app/src/extensions/registry.ts),
[settings](../packages/app/src/settings/extension/choices.svelte.ts)
and
[theme validation](../packages/app/src/settings/registered-theme.ts).
