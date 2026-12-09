import type { Step } from './step.ts';

export const auto: Step = async (ctx) => {
	const { say, run, head, next, num, tools, unavailable, set_mode } =
		ctx;

	const { signal, on_change } = ctx.input;
	await head();

	if (!on_change) return unavailable('Editing');

	set_mode('auto');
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
			? `Updated \`greet.ts\` to greet by name. The check, \`node --test\`, runs right after this reply and its result lands below. If you ran step ${num('widget')}, the widget above already shows the new line.\n\n`
			: `${result}\n\n`,
	);
	await say(
		`Try: Shift+Tab flips between auto and ask mode.\n\n${next()}`,
	);
};

export const ask: Step = async (ctx) => {
	const { say, run, head, next, tools, unavailable, set_mode } = ctx;
	const { signal, on_change } = ctx.input;
	await head();

	if (!on_change) return unavailable('Editing');

	set_mode('ask');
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
								"import { greet } from './greet.ts';",
								"import { farewell, greet } from './greet.ts';",
							)
							.trimEnd() +
						"\ntest('says goodbye', () => assert.equal(farewell('Ada'), 'Goodbye, Ada!'));\n",
				}),
			);

			await say(
				second.startsWith('Updated')
					? 'Both edits are in. The check runs next and now covers `farewell`.\n\n'
					: `${second}\n\n`,
			);
		}
	}

	set_mode('auto');
	await say(
		`I put you back in auto mode.\n\nTry: Shift+Tab to ask again.\n\n${next()}`,
	);
};

export const undo: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			'Every applied change keeps the text before and after, so it can be reverted.',
			'',
			'- `/undo` or Ctrl+Z (empty composer) reverts the latest turn with changes. Run it again to go back another turn.',
			'- `/rewind` or Esc Esc lists turns. Enter rewinds the conversation and files, `c` only the conversation, `b` branches into a new session. `/history` shows branches and agent sessions, including agents hidden with `h`; Enter on an agent resumes it as a session.',
			'',
			`I can undo step ${num('ask')} for you: the \`farewell\` function and its test come out again, and a file you changed since is skipped.`,
			'',
			'Try: type `/undo` now, then look at `greet.ts` in the widget. Then `/rewind` to see the turn list.',
			'',
			next(),
		].join('\n'),
	);
};
