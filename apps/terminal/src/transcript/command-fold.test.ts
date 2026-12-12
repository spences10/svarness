import { Settings } from '@svarness/app/settings/settings.svelte';
import {
	Conversation,
	type ChatModel,
	type CommandRunner,
} from '@svarness/core';
import { LspSession, report_changes } from '@svarness/lsp';
import { themes } from '@svarness/view';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

const lines = (count: number) =>
	Array.from({ length: count }, (_, i) => `row ${i + 1}`).join('\n') +
	'\n';

type Fake = {
	output: string;
	exit_code: number;
	hold?: Promise<void>;
};

// Runs each command with the output and exit code given for it.
function runner(fakes: Record<string, Fake>): CommandRunner {
	return {
		cwd: '/work',
		async run(command, { on_output }) {
			const fake = fakes[command];

			on_output(fake.output);
			await fake.hold;

			return {
				exit_code: fake.exit_code,
				timed_out: false,
				output: fake.output,
				omitted: 0,
			};
		},
	};
}

async function show(
	commands: string[],
	fakes: Record<string, Fake>,
	width = 90,
	activity = 'expanded',
) {
	const model: ChatModel = {
		async reply({ on_event, on_command }) {
			for (const command of commands)
				await on_command!({ command, timeout_seconds: 5 });
			on_event({ type: 'text', delta: 'Done.' });
		},
	};

	const chat = new Conversation({ model, shell: runner(fakes) });

	const ui = await testRender(App, {
		width,
		height: 40,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: Object.assign(new Settings(), {
				activity_display: activity,
			}),
		},
	});

	await ui.waitForFrame((s) => s.includes('SVARNESS'));

	return { chat, ui };
}

async function ask(ui: Awaited<ReturnType<typeof show>>['ui']) {
	await ui.mockInput.typeText('go');
	ui.mockInput.pressEnter();
}

const click_on = async (
	ui: Awaited<ReturnType<typeof show>>['ui'],
	frame: string,
	text: string,
) => {
	const rows = frame.split('\n');
	const row = rows.findIndex((l) => l.includes(text));

	await ui.mockMouse.click(rows[row].indexOf(text), row);
};

test.each([44, 110])(
	'compact activity expands in order and keeps errors visible at %i columns',
	async (width) => {
		const { chat, ui } = await show(
			['first', 'bad', 'last'],
			{
				first: { output: 'one\n', exit_code: 0 },
				bad: { output: 'boom\n', exit_code: 1 },
				last: { output: 'two\n', exit_code: 0 },
			},
			width,
			'compact',
		);

		try {
			await ask(ui);

			const closed = await ui.waitForFrame((s) =>
				s.includes('Done.'),
			);

			expect(closed).toContain('▸ 3 commands run, 1 failed');
			expect(closed).toContain('boom');
			expect(closed).not.toContain('Ran $');
			await click_on(ui, closed, '3 commands run');

			const details = await ui.waitForFrame((s) =>
				s.includes('Ran $ last'),
			);

			expect(details).toContain('Ran $ first');
			expect(details.indexOf('Ran $ first')).toBeLessThan(
				details.indexOf('boom'),
			);
			expect(details.indexOf('boom')).toBeLessThan(
				details.indexOf('Ran $ last'),
			);
			ui.mockInput.pressKey('o', { ctrl: true });

			const output = await ui.waitForFrame((s) =>
				s.includes('▼ Output (1 line) · ^O'),
			);

			await click_on(ui, output, '3 commands run');

			const again = await ui.waitForFrame(
				(s) => !s.includes('Ran $'),
			);

			expect(again).toContain('boom');
			expect(again).toContain('Done.');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
);

test('a generated language server report folds without hiding its failure count', async () => {
	const session = new LspSession({
		cwd: '/work',
		create_client() {
			throw new Error('offline');
		},
	});

	const report = await report_changes(
		session,
		['a.ts'],
		new AbortController().signal,
	);

	const { chat, ui } = await show([], {}, 90, 'compact');

	try {
		chat.restore([{ role: 'assistant', text: report! }]);

		const closed = await ui.waitForFrame((s) =>
			s.includes('▸ Diagnostics · 1 file · 1 failed'),
		);

		expect(closed).not.toContain('offline');
		await click_on(ui, closed, 'Diagnostics');
		await ui.waitForFrame((s) => s.includes('offline'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test.each([44, 110])(
	'saved diagnostics fold independently of other activity at %i columns',
	async (width) => {
		const { chat, ui } = await show([], {}, width, 'compact');

		const text = [
			'::skill(name="review")',
			'',
			'Done.',
			'',
			'Language server diagnostics for the changed files:',
			'```text',
			'Checked 3 file(s): 1 with diagnostics, 0 clean, 1 failed, 1 incomplete (not validated)',
			'',
			'a.ts: type error',
			'b.ts: server failed',
			'c.ts: validation incomplete',
			'```',
		].join('\n');

		try {
			chat.restore([{ role: 'assistant', text }]);

			const closed = await ui.waitForFrame((s) =>
				s.includes('Done.'),
			);

			expect(closed.replace(/\s+/g, ' ')).toContain(
				'▸ Diagnostics · 3 files · 1 with diagnostics · 1 failed · 1 incomplete',
			);
			expect(closed).not.toContain('type error');
			await click_on(ui, closed, 'Diagnostics');

			const details = await ui.waitForFrame((s) =>
				s.includes('type error'),
			);

			expect(details).toContain('▸ 1 skill loaded');
			expect(details).toContain('validation incomplete');
			await click_on(ui, details, '1 skill loaded');
			await ui.waitForFrame((s) => s.includes('Skill loaded'));
			ui.mockInput.pressKey('t', { ctrl: true });

			const toggled = await ui.waitForFrame(
				(s) => !s.includes('type error'),
			);

			expect(toggled).not.toContain('Skill loaded');
			ui.mockInput.pressKey('t', { ctrl: true });
			await ui.waitForFrame(
				(s) => s.includes('type error') && s.includes('Skill loaded'),
			);
			expect(chat.messages[0].text).toBe(text);
			chat.restore([
				{
					role: 'assistant',
					text: text.replace('Done.', 'Restored.'),
				},
			]);

			const restored = await ui.waitForFrame((s) =>
				s.includes('Restored.'),
			);

			expect(restored).not.toContain('Skill loaded');
			expect(restored).not.toContain('type error');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
);

test('a finished command is one collapsed line; click and Ctrl+O open and close it', async () => {
	const { chat, ui } = await show(['ls'], {
		ls: { output: lines(30), exit_code: 0 },
	});

	try {
		await ask(ui);

		const closed = await ui.waitForFrame((s) =>
			s.includes('▶ Output (30 lines) · ^O'),
		);

		expect(closed).toContain('Ran $ ls exit 0');
		expect(closed).not.toContain('row 30');

		await click_on(ui, closed, '▶ Output');

		const open = await ui.waitForFrame((s) => s.includes('row 30'));

		expect(open).toContain('▼ Output (30 lines) · ^O');
		expect(open).toContain('earlier lines');

		await click_on(ui, open, '▼ Output');
		await ui.waitForFrame((s) => !s.includes('row 30'));

		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => s.includes('row 30'));
		ui.mockInput.pressKey('o', { ctrl: true });

		const again = await ui.waitForFrame((s) => !s.includes('row 30'));

		expect(again).toContain('▶ Output (30 lines) · ^O');
		expect(again).not.toContain('^O output');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('a failed command opens with its error in view, and Ctrl+O closes it', async () => {
	const { chat, ui } = await show(['make'], {
		make: { output: 'compiling\nerror: boom\n', exit_code: 2 },
	});

	try {
		await ask(ui);

		const open = await ui.waitForFrame((s) =>
			s.includes('error: boom'),
		);

		expect(open).toContain('Failed $ make exit 2');
		expect(open).toContain('▼ Output (2 lines) · ^O');

		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => !s.includes('error: boom'));
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('compact activity replaces the live command line with a count when it finishes', async () => {
	const { promise: hold, resolve: finish } =
		Promise.withResolvers<void>();

	const { chat, ui } = await show(
		['build'],
		{
			build: { output: 'working\n', exit_code: 0, hold },
		},
		90,
		'compact',
	);

	try {
		await ask(ui);

		const live = await ui.waitForFrame((s) =>
			s.includes('▸ Running $ build'),
		);

		expect(live).not.toContain('Output (live)');
		finish();

		const done = await ui.waitForFrame((s) =>
			s.includes('▸ 1 command run'),
		);

		expect(done).not.toContain('$ build');
	} finally {
		finish();
		await ui.dispose();
		chat.dispose();
	}
});

test('Ctrl+O keeps a running command open when it fails', async () => {
	const { chat, ui } = await show([], {});

	try {
		chat.messages.push({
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
		await ui.waitForFrame((s) => s.includes('▶ Output (live)'));
		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => s.includes('▼ Output (live)'));
		const run = chat.messages[0].commands![0];
		run.status = 'done';
		run.exit_code = 1;

		const frame = await ui.waitForFrame((s) =>
			s.includes('Failed $ build'),
		);

		expect(frame).toContain('▼ Output (1 line)');
		expect(frame).toContain('build error');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('a running command shows a short live tail, then collapses when it finishes', async () => {
	let finish!: () => void;

	const hold = new Promise<void>((resolve) => {
		finish = resolve;
	});

	const { chat, ui } = await show(['build'], {
		build: { output: lines(10), exit_code: 0, hold },
	});

	try {
		await ask(ui);

		// Live output reaches the reply every 100 ms.
		await new Promise((r) => setTimeout(r, 250));

		const live = await ui.waitForFrame((s) => s.includes('row 10'));

		expect(live).toContain('Running $ build');
		expect(live).toContain('row 8');
		expect(live).not.toContain('row 7\n');
		expect(live).toContain('… 7 earlier lines');
		finish();

		const done = await ui.waitForFrame((s) =>
			s.includes('▶ Output (10 lines) · ^O'),
		);

		expect(done).not.toContain('row 10');
	} finally {
		finish();
		await ui.dispose();
		chat.dispose();
	}
});

test('a long command is cut with an ellipsis so exit and time stay on the header line', async () => {
	const long = `git diff ${'packages/core/src/some/deep/path.ts '.repeat(6)}`;

	const { chat, ui } = await show(
		[long.trim()],
		{ [long.trim()]: { output: 'x\n', exit_code: 0 } },
		70,
	);

	try {
		await ask(ui);

		const frame = await ui.waitForFrame((s) => s.includes('exit 0'));

		const header = frame
			.split('\n')
			.find((l) => l.includes('Ran $'))!;

		expect(header).toContain('…');
		expect(header).toMatch(/exit 0/);
		expect(header).toMatch(/exit 0.*s/);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

test('only the newest command card names Ctrl+O', async () => {
	const { chat, ui } = await show(['one', 'two'], {
		one: { output: 'a\nb\n', exit_code: 0 },
		two: { output: 'c\n', exit_code: 0 },
	});

	try {
		await ask(ui);

		const frame = await ui.waitForFrame((s) =>
			s.includes('▶ Output (1 line)'),
		);

		expect(frame).toMatch(/▶ Output \(2 lines\) +\n/);
		expect(frame).toContain('▶ Output (1 line) · ^O');
		expect(frame.match(/\^O/g)).toHaveLength(1);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

// The colours of "export" in the opened output of one command.
async function export_colours(command: string, width: number) {
	const { chat, ui } = await show(
		[command],
		{
			[command]: {
				output: 'export const answer = 42;\nreturn answer;\n',
				exit_code: 0,
			},
		},
		width,
	);

	try {
		await ask(ui);
		await ui.waitForFrame((s) => s.includes('▶ Output (2 lines)'));
		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => s.includes('export const'));
		await ui.renderOnce();

		return ui
			.captureSpans()
			.lines.flatMap((line) => line.spans)
			.filter((s) => s.text.trim() === 'export')
			.map((s) => s.fg.toInts().join());
	} finally {
		await ui.dispose();
		chat.dispose();
	}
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
