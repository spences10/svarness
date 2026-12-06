import type { ChatModel, Mode, ReplyInput } from '@svarness/core';
import { create_workspace_tools } from '@svarness/local';
import { format_size, image_dimensions } from './attachments';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Say = (text: string) => Promise<void>;

export const tour = [
	{ title: 'Markdown and components', phrase: 'show me components' },
	{ title: 'Live widget', phrase: 'watch the greeting' },
	{ title: 'Edit in auto mode', phrase: 'fix the greeting' },
	{ title: 'Ask mode review', phrase: 'review an edit' },
	{ title: 'Undo, rewind and branch', phrase: 'undo' },
	{ title: 'Context sidecar', phrase: 'context sidecar' },
	{ title: 'Model-written view', phrase: 'make a view' },
	{ title: 'Browser twin', phrase: 'browser twin' },
	{ title: 'Usage', phrase: 'usage' },
] as const;

const tour_list = tour
	.map((step, i) => `${i + 1}. ${step.title} (_${step.phrase}_)`)
	.join('\n');

export const welcome = [
	'**Welcome to the offline tour**',
	'',
	'Only the model is scripted. Files, checks, widgets, views, storage and the web page are real, in a scratch folder.',
	'',
	'Type a number, the words in brackets, or `next`:',
	'',
	tour_list,
	'',
	'Type `1` to start. `tour` lists these again.',
].join('\n');

const next_line = (n: number) =>
	n < tour.length
		? `Next: step ${n + 1}, ${tour[n].title}. Type \`next\` or \`${n + 1}\`.`
		: 'That was the last step. Type `tour` to list them again.';

// A scripted changelog over the 16 KiB tool-result limit, so reading it
// exercises the context sidecar.
export function make_changelog(versions = 130) {
	const added = [
		'a `{kind}` option on the file picker',
		'keyboard hints in the status bar',
		'a retry button for failed requests',
		'syntax colours for Svelte and TOML blocks',
		'`/history` search across saved sessions',
		'a copy action on code blocks',
		'themes can be switched while a reply streams',
		'a progress bar for long checks',
	];

	const fixed = [
		'the composer lost its draft after a theme change',
		'a long diff line pushed the scrollbar off screen',
		'a failed check kept showing the previous output',
		'the file picker skipped folders with spaces in the name',
		'ask mode applied the edit before the review closed',
		'the usage line showed a stale count after resume',
		'tab completion replaced the wrong command',
		'a chart with one row drew an empty bar',
	];

	const changed = [
		'check output keeps the last 40 lines',
		'settings are saved after every change',
		'the review panel opens on the first changed line',
		'directives render while their body is still streaming',
		'file reads accept larger files',
		'the status bar shows the check command',
	];

	const pick = (list: string[], i: number, k: number) =>
		list[(i * 3 + k * 5) % list.length];

	const out = ['# Changelog', ''];

	for (let i = 0; i < versions; i++) {
		const n = versions - i;
		const day = 1 + ((i * 7) % 28);
		const month = 1 + (Math.floor(i / 4) % 12);
		const year = 2026 - Math.floor(i / 48);
		const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
		out.push(`## 0.${n}.0 (${date})`, '', '### Added', '');

		for (let k = 0; k < 2; k++)
			out.push(
				`- Added ${pick(added, i, k)} (#${1000 + i * 4 + k}).`,
			);
		out.push('', '### Fixed', '');

		for (let k = 0; k < 2; k++)
			out.push(
				`- Fixed ${pick(fixed, i, k)} (#${1000 + i * 4 + k + 2}).`,
			);

		if (n === 57)
			out.push(
				'- Fixed `/rewind` leaving stale widgets running after a branch (#1337).',
			);
		out.push('', '### Changed', '');
		out.push(`- Changed: ${pick(changed, i, 0)} (#${900 + i}).`, '');
	}

	return out.join('\n');
}

// What the scripted model sends to create_view in step 7.
export const tour_view = {
	name: 'workspace-files',
	script: [
		"const listing = await tools.list({path: '.'});",
		"const names = listing.split('\\n').filter((n) => n && !n.endsWith('/') && !n.startsWith('[')).slice(0, 12);",
		'const files = [];',
		'for (const name of names) {',
		'\tconst text = await tools.read({path: name});',
		"\tconst lines = text.split('\\n').length - (text.endsWith('\\n') ? 1 : 0);",
		'\tfiles.push({ name, lines, kb: Math.round(text.length / 102.4) / 10 });',
		'}',
		'files.sort((a, b) => b.lines - a.lines);',
		'return {',
		'\tfiles,',
		'\trows: files.map((f) => ({ label: f.name, value: f.lines })),',
		'\tsmall: files.filter((f) => f.lines < 100).length,',
		'\ttotal: files.reduce((sum, f) => sum + f.lines, 0),',
		'};',
	].join('\n'),
	template: [
		'<Box gap={1}>',
		'\t<Text bold>{data.files.length} files, {data.total} lines</Text>',
		'\t<Chart title="Lines per file" type="bar" rows={data.rows} />',
		'\t<Box>',
		'\t\t{#each data.files as f}',
		'\t\t\t<Text pre>{f.name.padEnd(18, " ")}<Span fg="#888888">{f.lines} lines · {f.kb} KB</Span></Text>',
		'\t\t{/each}',
		'\t</Box>',
		'\t<Progress value={data.small} max={data.files.length} label="files under 100 lines" />',
		'</Box>',
	].join('\n'),
};

const greet_source =
	'export function greet(name: string) {\n\treturn "Hello";\n}\n';

const greet_test = `import { expect, test } from 'bun:test';\nimport { greet } from './greet';\ntest('greets by name', () => expect(greet('Ada')).toBe('Hello, Ada!'));\n`;

async function git(cwd: string, ...args: string[]) {
	const proc = Bun.spawn(
		[
			'git',
			'-c',
			'user.name=Tour',
			'-c',
			'user.email=tour@example.invalid',
			'-c',
			'commit.gpgsign=false',
			...args,
		],
		{
			cwd,
			stdout: 'ignore',
			stderr: 'ignore',
			env: {
				...process.env,
				GIT_CONFIG_GLOBAL: '/dev/null',
				GIT_CONFIG_NOSYSTEM: '1',
			},
		},
	);

	if ((await proc.exited) !== 0) throw new Error(`git ${args[0]}`);
}

// Only the model is simulated. File reads and writes, the check, widgets,
// views and the context sidecar are real.
export async function create_demo() {
	const cwd = await mkdtemp(join(tmpdir(), 'svarness-demo-'));
	const cleanup = () => rm(cwd, { recursive: true, force: true });
	let tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	let has_git = false;

	try {
		tools = await create_workspace_tools(cwd);
		await writeFile(
			join(cwd, 'README.md'),
			'# Greeting demo\n\nAn offline workspace with a greeting function and a test.\n',
		);
		await writeFile(join(cwd, 'greet.ts'), greet_source);
		await writeFile(join(cwd, 'greet.test.ts'), greet_test);
		await writeFile(join(cwd, 'CHANGELOG.md'), make_changelog());

		if (Bun.which('git')) {
			try {
				await git(cwd, 'init', '-q', '-b', 'main');
				await git(cwd, 'add', '-A');
				await git(cwd, 'commit', '-q', '-m', 'Initial commit');
				has_git = true;
			} catch {
				/* the git widget is skipped */
			}
		}
	} catch (error) {
		await cleanup();
		throw error;
	}

	// Set by bind(): the conversation the scripted model may switch modes on.
	let chat: { mode: Mode } | undefined;
	let last = 0;
	let calls = 0;

	async function say_to(
		text: string,
		on_event: ReplyInput['on_event'],
		signal: AbortSignal,
	) {
		for (const word of text.match(/\S+\s*/g) ?? []) {
			signal.throwIfAborted();
			on_event({ type: 'text', delta: word });
			await Bun.sleep(8);
		}
	}

	// One tool call, reported like the live model reports it.
	async function tool(
		on_event: ReplyInput['on_event'],
		name: string,
		run: () => Promise<string>,
	) {
		const call_id = `demo-${++calls}`;
		const started_at = Date.now();
		on_event({ type: 'tool_start', call_id, name });
		let result = '';
		let is_error = false;

		try {
			result = await run();

			return result;
		} catch (error) {
			is_error = true;
			throw error;
		} finally {
			on_event({
				type: 'tool_end',
				call_id,
				name,
				started_at,
				ended_at: Date.now(),
				is_error,
				result_bytes: result.length,
			});
		}
	}

	async function step(
		n: number,
		input: ReplyInput,
		say: Say,
	): Promise<void> {
		const { signal, on_event, on_change, widgets, views, context } =
			input;

		const run = (name: string, fn: () => Promise<string>) =>
			tool(on_event, name, fn);

		const head = (title: string) =>
			say(`**Step ${n} of ${tour.length} · ${title}**\n\n`);

		const unavailable = (what: string) =>
			say(
				`${what} is not available in this launch, so this step cannot run. ${next_line(n)}`,
			);

		last = n;

		switch (n) {
			case 1: {
				await head('Markdown and components');
				await say(
					[
						'Replies are Markdown: _emphasis_, *strong*, `inline code`, links like <https://svelte.dev> and highlighted code.',
						'',
						'```ts',
						'export function greet(name: string) {',
						'\treturn `Hello, ${name}!`;',
						'}',
						'```',
						'',
						'Components are _directives_ the model writes inline. They only carry data, never code.',
						'',
						':::callout(kind=tip)',
						'This callout, the chart, tree and progress bar below are all live components.',
						':::',
						'',
						':::chart(type=bar, title="Tests per package")',
						'| package | tests |',
						'|---|--:|',
						'| core | 14 |',
						'| model | 21 |',
						'| history | 8 |',
						'| views | 17 |',
						':::',
						'',
						':::tree(title="Tour workspace")',
						'- README.md',
						'- CHANGELOG.md',
						'- greet.ts',
						'- greet.test.ts',
						':::',
						'',
						'::progress(value=1, max=9, label="Tour steps")',
						'',
						':::details(summary="How the tour works")',
						'Only the model is scripted. Files, checks, widgets and storage are real, in a temporary folder.',
						':::',
						'',
						'Usage so far, read live from telemetry:',
						'',
						'::usage(scope=session)',
						'',
						'Try: click the details line to open it, and press PgUp to scroll back to the chart.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 2: {
				await head('Live widget');

				if (!widgets) return unavailable('Live widgets');
				await say(
					'A widget is a result that stays live. Pinning `greet.ts`.\n\n',
				);
				await run('watch', () =>
					widgets.watch('file', { path: 'greet.ts' }),
				);

				if (
					has_git &&
					widgets.sources.some((s) => s.name === 'git_status')
				) {
					await say('And the git status of the workspace.\n\n');
					await run('watch', () => widgets.watch('git_status', {}));
				}

				await say(
					[
						'Both refresh when files change.',
						'',
						'Try: `/widgets` lists them, `/unwatch 1` stops one, and `/watch file README.md` pins your own.',
						'',
						'Step 3 edits `greet.ts`, so you will see both widgets change.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 3: {
				await head('Edit in auto mode');

				if (!on_change) return unavailable('Editing');

				if (chat) chat.mode = 'auto';
				await run('read', () => tools.read('greet.ts', signal));
				await say(
					'Auto mode writes edits as soon as I propose them. Fixing the greeting.\n\n',
				);

				const result = await run('edit_file', () =>
					on_change({
						path: 'greet.ts',
						old_text: 'return "Hello";',
						new_text: 'return `Hello, ${name}!`;',
					}),
				);

				await say(
					result.startsWith('Updated')
						? 'Updated `greet.ts` to greet by name. The check, `bun test`, runs right after this reply and its result lands below. If you ran step 2, the widget above already shows the new line.\n\n'
						: `${result}\n\n`,
				);
				await say(
					`Try: Shift+Tab flips between auto and ask mode.\n\n${next_line(n)}`,
				);

				return;
			}

			case 4: {
				await head('Ask mode review');

				if (!on_change) return unavailable('Editing');

				if (chat) chat.mode = 'ask';
				await say(
					[
						'I switched to ask mode; the status bar says so. Now every edit waits for you. I am adding a `farewell` function and a test for it.',
						'',
						'In the review panel:',
						'',
						'- Enter applies this edit',
						'- A applies it and every later edit',
						'- E edits the new contents first',
						'- Esc declines',
						'',
						'',
					].join('\n'),
				);
				const code = await tools.read('greet.ts', signal);

				if (code.includes('farewell')) {
					await say(
						'`farewell` is already there from an earlier run, so there is nothing to propose.\n\n',
					);
				} else {
					const first = await run('edit_file', () =>
						on_change({
							path: 'greet.ts',
							contents: `${code.trimEnd()}\n\nexport function farewell(name: string) {\n\treturn \`Goodbye, \${name}!\`;\n}\n`,
						}),
					);

					if (!first.startsWith('Updated')) {
						await say(
							first.includes('declined')
								? 'You declined, so nothing was written and I skip the test.\n\n'
								: `${first}\n\n`,
						);
					} else {
						const spec = await tools.read('greet.test.ts', signal);

						const second = await run('edit_file', () =>
							on_change({
								path: 'greet.test.ts',
								contents:
									spec
										.replace(
											"import { greet } from './greet';",
											"import { farewell, greet } from './greet';",
										)
										.trimEnd() +
									"\ntest('says goodbye', () => expect(farewell('Ada')).toBe('Goodbye, Ada!'));\n",
							}),
						);

						await say(
							second.startsWith('Updated')
								? 'Both edits are in. The check runs next and now covers `farewell`.\n\n'
								: `${second}\n\n`,
						);
					}
				}

				if (chat) chat.mode = 'auto';
				await say(
					`I put you back in auto mode.\n\nTry: Shift+Tab to ask again.\n\n${next_line(n)}`,
				);

				return;
			}

			case 5: {
				await head('Undo, rewind and branch');
				await say(
					[
						'Every applied change keeps the text before and after, so it can be reverted.',
						'',
						'- `/undo` or Ctrl+Z (empty composer) reverts the latest turn with changes. Run it again to go back another turn.',
						'- `/rewind` or Esc Esc lists turns. Enter rewinds the conversation and files, `c` only the conversation, `b` branches into a new session. `/history` shows branches.',
						'',
						'I can undo step 4 for you: the `farewell` function and its test come out again, and a file you changed since is skipped.',
						'',
						'Try: type `/undo` now, then look at `greet.ts` in the widget. Then `/rewind` to see the turn list.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 6: {
				await head('Context sidecar');

				if (!context) return unavailable('The context sidecar');

				const text = await run('read', () =>
					tools.read('CHANGELOG.md', signal),
				);

				const kb = (text.length / 1024).toFixed(0);
				await say(
					`Read \`CHANGELOG.md\`, ${kb} KB. A tool result over 16 KiB would flood the model, so the full text goes to a local sidecar and I get a receipt.\n\n`,
				);

				const stored = context.capture({
					tool: 'read',
					summary: 'read CHANGELOG.md',
					text,
				});

				await say(
					`Stored as source \`${stored.id}\`: ${stored.bytes} bytes, ${stored.lines} lines, ${stored.chunks} chunks.\n\nSearching it for the stale widgets bug.\n\n`,
				);

				const hit = await run('context_search', async () => {
					const [first] = context.search('stale widgets branch', 3);

					return first
						? `chunk ${first.ordinal} (${first.title}): ${first.snippet.replace(/\s+/g, ' ')}`
						: 'No matches.';
				});

				await say(
					[
						hit.startsWith('chunk') ? `> ${hit}` : hit,
						'',
						'`context_get` reads whole chunks when a snippet is not enough.',
						'',
						'Try: `/settings` (F2) has a Context sidecar switch. With it off, oversized output is an error.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 7: {
				await head('Model-written view');

				if (!views) return unavailable('Views');
				await say(
					'I write a script that runs in a sandbox over the workspace, and a template that lays out what it returns.\n\n',
				);

				const result = await run('create_view', () =>
					views.create(
						tour_view.name,
						tour_view.template,
						tour_view.script,
					),
				);

				await say(
					[
						result.startsWith('Showing view')
							? 'The script counted lines in every file; the template used `Box`, `Text`, `Chart` and `Progress`.'
							: result,
						'',
						'Try: ask `make a view` again after step 3 or 4 and the numbers change. The script is read-only and the template cannot run code.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 8: {
				await head('Browser twin');
				await say(
					[
						'`/web` starts a page on `127.0.0.1` that mirrors this session. I do not start it for you.',
						'',
						'- The same conversation, live: send messages, stop a reply, toggle auto and ask mode, undo, review edits.',
						'- Views draw in sandboxed frames that cannot read the page or its token.',
						'- `#/usage` on that page charts usage and tool time.',
						'',
						'Try: type `/web`, open the link on this machine, and send `usage` from the browser.',
						'',
						next_line(n),
					].join('\n'),
				);

				return;
			}

			case 9: {
				await head('Usage');
				await say(
					[
						'Every reply ends with a usage line: tokens, cost and time for its requests. This tour reports scripted numbers, so they grow as you go.',
						'',
						'`/usage` shows the same totals for the session and the workspace, with tool time. Here is the workspace:',
						'',
						'::usage(scope=workspace)',
						'',
						'Try: `/usage`, then `/history` for the sessions behind these totals.',
						'',
						'That was the last step. Type `/new` for a fresh tour, or `tour` to list the steps.',
					].join('\n'),
				);

				return;
			}
		}
	}

	const phrases: RegExp[] = [
		/\b(components?|markdown|showcase|show me)\b/i,
		/^watch\b|\bwidgets?\b/i,
		/^(edit|change|fix|update)\b|\bauto mode\b/i,
		/\b(ask mode|review)\b/i,
		/\b(undo|rewind|branch(ing)?)\b/i,
		/\b(context|sidecar|changelog)\b/i,
		/\bviews?\b/i,
		/\b(browser|web|twin)\b/i,
		/\busage\b/i,
	];

	const respond: ChatModel['reply'] = async (input) => {
		const { messages, signal, on_event, on_change } = input;
		signal.throwIfAborted();
		const say: Say = (text) => say_to(text, on_event, signal);
		const users = messages.filter((m) => m.role === 'user');
		const prompt = (users.at(-1)?.text ?? '').trim();
		const images = users.at(-1)?.images;

		if (images?.length)
			return say(
				images
					.map((image, i) => {
						const label = `[Image #${i + 1}] \`${image.name}\``;

						if (image.omitted) return `${label} was not kept.`;

						const size = image_dimensions(
							Buffer.from(image.data, 'base64'),
						);

						return (
							`${label}: ${image.mime}, ${format_size(image.bytes)}` +
							(size
								? `, ${size.width} x ${size.height} pixels.`
								: '.')
						);
					})
					.join('\n\n') +
					'\n\nThe scripted model cannot see pictures, only read their headers.',
			);
		const number = /^(?:step\s*)?(\d)\s*[.)]?$/i.exec(prompt);

		if (number && +number[1] >= 1 && +number[1] <= tour.length)
			return step(+number[1], input, say);

		if (/^(next|continue|go on|n)\s*[.!]?$/i.test(prompt)) {
			if (last >= tour.length)
				return say(
					`You finished the tour.\n\n${tour_list}\n\nPick one to repeat.`,
				);

			return step(last + 1, input, say);
		}

		const previous = users.at(-2);

		if (
			previous &&
			/\b(previous|last|before|just (ask|say|said))\b/i.test(prompt)
		)
			return say(`Your previous message was: ${previous.text}`);

		if (/^(help|tour|steps|menu)\b/i.test(prompt))
			return say(
				`The tour:\n\n${tour_list}\n\nType a number or \`next\`.`,
			);

		if (
			on_change &&
			/^(?:make|create|add) (?:a |an |the )?(?:new )?file\b/i.test(
				prompt,
			)
		) {
			const path =
				prompt.match(/\b(?:called|named) ([\w./-]+)/i)?.[1] ??
				'NOTES.md';

			return say(
				await tool(on_event, 'write_file', () =>
					on_change({ path, contents: '# Notes\n' }),
				),
			);
		}

		if (/\breadme\b/i.test(prompt)) {
			const text = await tool(on_event, 'read', () =>
				tools.read('README.md', signal),
			);

			return say(text);
		}

		const found = phrases.findIndex((p) => p.test(prompt));

		if (found >= 0) return step(found + 1, input, say);

		return say(
			`I only know the tour.\n\n${tour_list}\n\nType a number or \`next\`.`,
		);
	};

	// Report scripted usage so the usage line and ::usage have numbers to show.
	const model: ChatModel = {
		async reply(input) {
			const started_at = Date.now();
			let output = 0;
			await respond({
				...input,
				on_event(event) {
					if (event.type === 'text') output += event.delta.length;
					input.on_event(event);
				},
			});

			const prompt = input.messages.reduce(
				(n, m) => n + m.text.length,
				0,
			);

			input.on_event({
				type: 'request',
				provider: 'demo',
				model: 'scripted',
				started_at,
				ended_at: Date.now(),
				stop_reason: 'stop',
				input_tokens: Math.ceil(prompt / 4) + 40,
				output_tokens: Math.ceil(output / 4) + 5,
				cache_read_tokens: Math.ceil(prompt / 8),
				cache_write_tokens: 0,
				cost_usd: 0,
			});
		},
	};

	return {
		cwd,
		check: [process.execPath, 'test', 'greet.test.ts'],
		model,
		tools,
		welcome: welcome,
		// Lets the scripted model switch auto and ask mode in step 3 and 4.
		bind(conversation: { mode: Mode }) {
			chat = conversation;
		},
		cleanup,
	};
}
