import { max_diff_bytes } from '@svarness/history';
import type { Step } from './step.ts';

export const edit: Step = async (ctx) => {
	const { say, run, head, next, num, tools, unavailable } = ctx;
	const { signal, on_change } = ctx.input;
	await head();

	if (!on_change) return unavailable('Editing');

	await run('read', () => tools.read('greet.ts', signal));
	await say(
		'An edit is written as soon as I make it. Expand the activity summary to see the diff. In a live session, click Diagnostics for the per-file report. If a server cannot start, one warning lists all affected files. Fixing the greeting.\n\n',
	);

	const result = await ctx.tool('edit_file', () =>
		on_change({
			path: 'greet.ts',
			old_text: 'return "Hello";',
			new_text: 'return `Hello, ${name}!`;',
		}),
	);

	await say(
		!result.is_error
			? `Updated \`greet.ts\` to greet by name. The check, \`node --test\`, runs right after this reply. In Compact mode, click the check result below for the test output. If you ran step ${num('widget')}, the widget above already shows the new line.\n\n`
			: `${result.text}\n\n`,
	);
	await say(next());
};

export const undo: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			`This session keeps the file before and after each edit. Saved history omits the text if those two versions together exceed ${max_diff_bytes / 1024} KiB.`,
			'',
			'- `/undo` or Ctrl+Z (empty composer) reverts the latest turn with changes. Run it again to go back another turn.',
			'- `/rewind` or Esc Esc lists turns. Enter rewinds the conversation and files, `c` only the conversation, `b` branches into a new session. Rewind to the first turn and the session stays in `/history` with an empty conversation.',
			'- `/history` shows branches and agent sessions, including agents hidden with `h`; Enter on an agent resumes it as a session.',
			'',
			`I can undo step ${num('edit')} for you: \`greet.ts\` goes back to the plain greeting unless you edited it. Both screens list skipped and failed files.`,
			'',
			'Try: type `/undo` now, then look at `greet.ts` in the widget. Then `/rewind` to see the turn list.',
			'',
			next(),
		].join('\n'),
	);
};
