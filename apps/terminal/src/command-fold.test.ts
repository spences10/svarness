import {
	Conversation,
	type ChatModel,
	type CommandRunner,
} from '@svarness/core';
import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { Settings } from './settings.svelte';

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
		allowlisted: () => false,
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
			settings: new Settings(),
		},
	});

	await ui.waitForFrame((s) => s.includes('Auto-apply edits'));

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

test('a finished command is one collapsed line; click and Ctrl+O open and close it', async () => {
	const { chat, ui } = await show(['ls'], {
		ls: { output: lines(30), exit_code: 0 },
	});

	try {
		await ask(ui);

		const closed = await ui.waitForFrame((s) =>
			s.includes('▶ Output (30 lines)'),
		);

		expect(closed).toContain('Ran $ ls exit 0');
		expect(closed).not.toContain('row 30');

		await click_on(ui, closed, '▶ Output');

		const open = await ui.waitForFrame((s) => s.includes('row 30'));

		expect(open).toContain('▼ Output (30 lines)');
		expect(open).toContain('earlier lines');

		await click_on(ui, open, '▼ Output');
		await ui.waitForFrame((s) => !s.includes('row 30'));

		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => s.includes('row 30'));
		ui.mockInput.pressKey('o', { ctrl: true });

		const again = await ui.waitForFrame((s) => !s.includes('row 30'));

		expect(again).toContain('^O output');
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
		expect(open).toContain('▼ Output (2 lines)');

		ui.mockInput.pressKey('o', { ctrl: true });
		await ui.waitForFrame((s) => !s.includes('error: boom'));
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
			s.includes('▶ Output (10 lines)'),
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
