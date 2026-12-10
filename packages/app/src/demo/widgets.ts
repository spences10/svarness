import type { Step } from './step.ts';

export const widget: Step = async (ctx) => {
	const { say, run, head, next, num, has_git, unavailable } = ctx;
	const { widgets } = ctx.input;
	await head();

	if (!widgets) return unavailable('Live widgets');
	await say(
		'A widget is a result that stays live. Starting one on `greet.ts`; it stays in this reply, with a `pin` control in its header.\n\n',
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
			'Try: Ctrl+P pins the newest widget in the reply, or click `pin` on either. `/widgets` lists them, `/unwatch 1` stops one, and `/watch file README.md` starts your own, pinned straight away.',
			'',
			`Step ${num('edit')} edits \`greet.ts\`, so you will see both widgets change.`,
			'',
			next(),
		].join('\n'),
	);
};

// The id in "Watching file greet.ts as widget 3. ..."
const watched_widget_id = (text: string) =>
	Number(/as widget (\d+)/.exec(text)?.[1]);

export const pins: Step = async (ctx) => {
	const { say, run, head, next, unavailable } = ctx;
	const { widgets } = ctx.input;
	await head();

	if (!widgets) return unavailable('Live widgets');
	await say(
		'Pinned widgets stay visible while the conversation scrolls. I start three and pin two of them with the `pin` tool: `README.md` and the test file.\n\n',
	);

	for (const path of ['README.md', 'greet.test.ts']) {
		const started = await run('watch', () =>
			widgets.watch('file', { path }),
		);

		await run('pin', async () =>
			widgets.pin(watched_widget_id(started)),
		);
	}

	await say('The third stays in this reply, so you can pin it.\n\n');
	await run('watch', () =>
		widgets.watch('file', { path: 'greet.ts' }),
	);
	await say(
		[
			'At 110 columns or more the pins stack in a column on the right. A narrower terminal shows a strip above the composer, three rows and then `+N more pinned`.',
			'',
			'Try: Ctrl+P pins the third widget. Ctrl+X unpins the newest pin, and the `×` on a pin does the same. `/pin <id>` pins by number, `/widgets` lists the ids, and `/unwatch <id>` stops one for good.',
			'',
			'Pins are saved with the session and start again from their source when you resume it.',
			'',
			next(),
		].join('\n'),
	);
};
