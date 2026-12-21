import type { Step } from './step.ts';

export const edit: Step = async (ctx) => {
	const { say, run, head, next, num, tools, unavailable } = ctx;
	const { signal, on_change } = ctx.input;
	await head();

	if (!on_change) return unavailable('Editing');

	await run('read', () => tools.read('greet.ts', signal));
	await say(
		'An edit is written as soon as I make it. Click the edited file to see the diff. In a live session, click Diagnostics for the per-file report. If a server cannot start, one warning lists all affected files. Fixing the greeting.\n\n',
	);

	const result = await ctx.run_tool('edit_file', () =>
		on_change({
			path: 'greet.ts',
			old_text: 'return "Hello";',
			new_text: 'return `Hello, ${name}!`;',
		}),
	);

	await say(
		!result.is_error
			? `Updated \`greet.ts\` to greet by name. If you ran step ${num('widget')}, the widget above already shows the new line.\n\n`
			: `${result.text}\n\n`,
	);
	await say(
		'Try `@grt` in the composer. Ctrl+G previews the file, Enter inserts its path, and Esc closes the picker.\n\n',
	);
	await say(next());
};

export const undo: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			'Every applied change keeps the text before and after, so it can be reverted.',
			'',
			'- `/undo` or Ctrl+Z (empty composer) reverts the latest turn with changes. Run it again to go back another turn.',
			'- `/rewind` or Esc Esc lists turns. Enter rewinds the conversation and files, `c` only the conversation, `b` branches before that turn.',
			'- `/fork` copies through the latest reply and switches to the copy. `/fork experiment` names it. Both sessions share files.',
			'- `/history` switches between sessions. It also lists agents, including those hidden with `h`; Enter on an agent resumes it as a session.',
			'',
			`I can undo step ${num('edit')} for you: \`greet.ts\` goes back to the plain greeting, and a file you changed since is skipped.`,
			'',
			'Try: type `/undo` now, then look at `greet.ts` in the widget. Then `/rewind` to see the turn list.',
			'',
			next(),
		].join('\n'),
	);
};
