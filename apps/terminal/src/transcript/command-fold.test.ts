import { Conversation, type ChatModel } from '@svarness/core';
import { themes } from '@svarness/view';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import { click_on, render_transcript } from './test-transcript.ts';

const lines = (count: number) =>
	Array.from({ length: count }, (_, i) => `row ${i + 1}`).join('\n') +
	'\n';

type Fake = {
	output: string;
	exit_code: number;
	hold?: Promise<void>;
};

// Run the fixture commands in the order they were given.
function commands(
	fakes: Record<string, Fake>,
	width = 90,
	activity: 'compact' | 'expanded' = 'expanded',
) {
	const model: ChatModel = {
		async reply({ on_event, on_command }) {
			for (const command of Object.keys(fakes))
				await on_command!({ command, timeout_seconds: 5 });
			on_event({ type: 'text', delta: 'Done.' });
		},
	};

	const chat = new Conversation({
		model,
		shell: {
			cwd: '/work',
			async run(command, { on_output }) {
				const { output, exit_code, hold } = fakes[command];
				on_output(output);
				await hold;

				return { exit_code, timed_out: false, output, omitted: 0 };
			},
		},
	});

	return render_transcript({ chat, width, activity });
}

async function ask(ui: Awaited<ReturnType<typeof commands>>) {
	await ui.frame('SVARNESS');
	await ui.mockInput.typeText('go');
	ui.mockInput.pressEnter();
}

test.each([44, 110])(
	'compact activity expands in order and keeps errors visible at %i columns',
	async (width) => {
		await using ui = await commands(
			{
				first: { output: 'one\n', exit_code: 0 },
				bad: { output: 'boom\n', exit_code: 1 },
				last: { output: 'two\n', exit_code: 0 },
			},
			width,
			'compact',
		);

		await ask(ui);

		const closed = await ui.frame('Done.');
		const summary = '▸ 3 commands · 1 failed';
		expect(closed).toContain(summary);
		expect(closed).toContain('boom');
		expect(closed).not.toContain('Ran $');

		await click_on(ui, closed, summary);
		const details = await ui.frame('Ran $ last');
		expect(details).toContain('Ran $ first');
		expect(details.indexOf('Ran $ first')).toBeLessThan(
			details.indexOf('boom'),
		);
		expect(details.indexOf('boom')).toBeLessThan(
			details.indexOf('Ran $ last'),
		);

		ui.ctrl('o');
		const output = await ui.frame('▼ Output (1 line) · ^O');
		await click_on(ui, output, '3 commands');
		const again = await ui.gone('Ran $');
		expect(again).toContain('boom');
		expect(again).toContain('Done.');
	},
);

test.each([44, 110])(
	'adjacent commands open in place without moving the header at %i columns',
	async (width) => {
		await using ui = await render_transcript({
			width,
			height: 28,
			activity: 'compact',
			messages: [
				{ role: 'assistant', text: lines(36) },
				{
					role: 'assistant',
					text: 'Intro\n\n::command(index=0)\n\n::command(index=1)\n\nAfter\n\n::command(index=2)\n\nDone.',
					commands: ['first', 'second', 'third'].map((command) => ({
						command,
						cwd: '.',
						status: 'done',
						exit_code: 0,
						output: 'ok',
					})),
				},
			],
		});

		const summary = '2 commands';

		const row = (frame: string) =>
			frame.split('\n').findIndex((line) => line.includes(summary));

		const before = await ui.frame('Done.');
		expect(before).toMatch(/Intro.*2 commands.*After.*1 command/s);
		await click_on(ui, before, summary);
		const opened = await ui.frame('Ran $ second');
		expect(row(opened)).toBe(row(before));
		expect(opened).not.toContain('Ran $ third');
		await click_on(ui, opened, summary);
		expect(row(await ui.gone('Ran $ second'))).toBe(row(before));
	},
);

test('a finished command is one collapsed line; click and Ctrl+O open and close it', async () => {
	await using ui = await commands({
		ls: { output: lines(30), exit_code: 0 },
	});

	await ask(ui);

	const closed = await ui.frame('▶ Output (30 lines) · ^O');
	expect(closed).toContain('Ran $ ls exit 0');
	expect(closed).not.toContain('row 30');

	await click_on(ui, closed, '▶ Output');
	const open = await ui.frame('row 30');
	expect(open).toContain('▼ Output (30 lines) · ^O');
	expect(open).toContain('earlier lines');

	await click_on(ui, open, '▼ Output');
	await ui.gone('row 30');

	ui.ctrl('o');
	await ui.frame('row 30');
	ui.ctrl('o');
	const again = await ui.gone('row 30');
	expect(again).toContain('▶ Output (30 lines) · ^O');
	expect(again).not.toContain('^O output');
});

test('a failed command opens with its error in view, and Ctrl+O closes it', async () => {
	await using ui = await commands({
		make: { output: 'compiling\nerror: boom\n', exit_code: 2 },
	});

	await ask(ui);

	const open = await ui.frame('error: boom');
	expect(open).toContain('Failed $ make exit 2');
	expect(open).toContain('▼ Output (2 lines) · ^O');

	ui.ctrl('o');
	await ui.gone('error: boom');
});

test.each([44, 110])(
	'live commands stay in the reply at %i columns',
	async (width) => {
		const { promise: hold, resolve: finish } =
			Promise.withResolvers<void>();

		const script = `build; ${'git status; '.repeat(12)}echo last`;

		await using ui = await commands(
			{
				lint: { output: 'ok\n', exit_code: 0 },
				[script]: { output: 'compiling\n', exit_code: 0, hold },
			},
			width,
			'compact',
		);

		try {
			await ask(ui);
			const live = await ui.frame('▸ Running $ build');
			expect(live).toMatch(
				/▸ 1 command.*▸ Running \$ build[^\n]*… · \^O.*╭[^\n]*Working… \d+s/s,
			);
			expect(live.match(/\$ build/g)).toHaveLength(1);
			expect(live).not.toContain('echo last');
			expect(live).not.toContain('Output (live)');
			await click_on(ui, live, '▸ Running');
			const open = await ui.frame('compiling');
			expect(open).toContain('last');
			ui.ctrl('o');
			await ui.gone('compiling');
			finish();

			const done = await ui.frame('▸ 2 commands');
			expect(done).not.toContain('$ build');
		} finally {
			finish();
		}
	},
);

test('Ctrl+O keeps a running command open when it fails', async () => {
	await using ui = await render_transcript({ activity: 'expanded' });
	await ui.frame('SVARNESS');
	ui.chat.messages.push({
		role: 'assistant',
		text: '::command(index=0)',
		commands: [
			{
				command: 'build',
				cwd: '.',
				output: 'build error\n',
				status: 'running',
			},
		],
	});
	await ui.frame('▸ Running $ build');
	ui.ctrl('o');
	await ui.frame('▼ Output (live)');

	const run = ui.chat.messages[0].commands![0];
	run.status = 'done';
	run.exit_code = 1;
	const frame = await ui.frame('Failed $ build');
	expect(frame).toContain('▼ Output (1 line)');
	expect(frame).toContain('build error');
});

test('a running command keeps its output folded through completion', async () => {
	const { promise: hold, resolve: finish } =
		Promise.withResolvers<void>();

	await using ui = await commands({
		build: { output: lines(10), exit_code: 0, hold },
	});

	try {
		await ask(ui);
		const live = await ui.frame('▸ Running $ build');
		expect(live).not.toContain('Output (live)');
		expect(live).not.toContain('row 10');
		expect(live).not.toContain('earlier lines');
		finish();

		const done = await ui.frame('▶ Output (10 lines) · ^O');
		expect(done).not.toContain('row 10');
	} finally {
		finish();
	}
});

test('a long command is cut with an ellipsis so exit and time stay on the header line', async () => {
	const long = `git diff ${'packages/core/src/some/deep/path.ts '.repeat(6)}`;

	await using ui = await commands(
		{ [long.trim()]: { output: 'x\n', exit_code: 0 } },
		70,
	);

	await ask(ui);

	const frame = await ui.frame('exit 0');
	const header = frame.split('\n').find((l) => l.includes('Ran $'))!;
	expect(header).toContain('…');
	expect(header).toMatch(/exit 0/);
	expect(header).toMatch(/exit 0.*s/);
});

test('only the newest command card names Ctrl+O', async () => {
	await using ui = await commands({
		one: { output: 'a\nb\n', exit_code: 0 },
		two: { output: 'c\n', exit_code: 0 },
	});

	await ask(ui);

	const frame = await ui.frame('▶ Output (1 line)');
	expect(frame).toMatch(/▶ Output \(2 lines\) +\n/);
	expect(frame).toContain('▶ Output (1 line) · ^O');
	expect(frame.match(/\^O/g)).toHaveLength(1);
});

// The colours of "export" in the opened output of one command.
async function export_colours(command: string, width: number) {
	await using ui = await commands(
		{
			[command]: {
				output: 'export const answer = 42;\nreturn answer;\n',
				exit_code: 0,
			},
		},
		width,
	);

	await ask(ui);
	await ui.frame('▶ Output (2 lines)');
	ui.ctrl('o');
	await ui.frame('export const');
	await ui.renderOnce();

	return ui
		.captureSpans()
		.lines.flatMap((line) => line.spans)
		.filter((s) => s.text.trim() === 'export')
		.map((s) => s.fg.toInts().join());
}

test.each([40, 90])(
	'the output of cat on one file is coloured by its language, and other output stays plain, at %i columns',
	async (width) => {
		const keyword = RGBA.fromHex(themes[0].syntax.keyword)
			.toInts()
			.join();

		expect(await export_colours('cat src/a.ts', width)).toContain(
			keyword,
		);

		expect(
			await export_colours('echo src/a.ts', width),
		).not.toContain(keyword);
	},
);
