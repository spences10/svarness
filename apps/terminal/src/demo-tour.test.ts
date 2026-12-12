import { create_demo } from '@svarness/app/demo';
import {
	numbered_step,
	tour,
	worded_step,
} from '@svarness/app/demo/tour';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import {
	create_command_runner,
	create_local_sources,
	run_check,
} from '@svarness/local';
import { until } from '@svarness/test-support';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

// The tour in the real app, with a real shell, over a model that is only
// scripted.
async function with_tour(
	run: (
		ui: Awaited<ReturnType<typeof testRender>>,
		chat: Conversation,
		cwd: string,
	) => Promise<void>,
	width = 84,
) {
	const demo = await create_demo();

	const chat = new Conversation({
		model: demo.model,
		writer: demo.tools.writer,
		views: { run: demo.tools.view_script },
		checker: (argv, signal) => run_check(demo.cwd, argv, signal),
		check: () => demo.check,
		sources: create_local_sources({
			cwd: demo.cwd,
			read: demo.tools.read,
			check: () => demo.check,
		}),
		shell: create_command_runner({ cwd: demo.cwd }),
	});

	const ui = retry_frame_waits(
		await testRender(App, {
			width,
			height: 60,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline demo',
				settings: new Settings(),
				welcome: demo.welcome,
				cwd: demo.cwd,
			},
		}),
	);

	try {
		await run(ui, chat, demo.cwd);
	} finally {
		await ui.dispose();
		chat.dispose();
		await demo.cleanup();
	}
}

type Ui = Awaited<ReturnType<typeof testRender>>;

async function ask(ui: Ui, chat: Conversation, text: string) {
	const before = chat.messages.length;
	await ui.mockInput.typeText(text);
	ui.mockInput.pressEnter();
	await until(() => chat.messages.length === before + 2);
}

const idle = (chat: Conversation) =>
	until(() => chat.phase === 'idle');

test('steps past nine are matched by number, "step N" and phrase', () => {
	expect(tour.length).toBeGreaterThan(9);
	expect(numbered_step('12')).toBe(12);
	expect(numbered_step('Step 13.')).toBe(13);
	expect(numbered_step('step 10)')).toBe(10);
	expect(numbered_step('14')).toBeUndefined();
	expect(numbered_step('0')).toBeUndefined();
	expect(numbered_step('1 2')).toBeUndefined();

	for (const [i, step] of tour.entries()) {
		expect(worded_step(step.phrase)).toBe(i + 1);
		expect(worded_step(step.title)).toBe(i + 1);
	}
});

test(
	'next walks from step eight to step ten',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, '8');
			await idle(chat);

			for (const n of [9, 10]) {
				await ask(ui, chat, 'next');
				await idle(chat);
				expect(chat.messages.at(-1)!.text).toContain(
					`Step ${n} of ${tour.length} · ${tour[n - 1].title}`,
				);
			}
		}),
	30_000,
);

test(
	'step 3 pins two widgets and leaves a third in the reply',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, 'pin the widgets');
			await idle(chat);

			expect(chat.pinned.map((w) => w.args.path)).toEqual([
				'README.md',
				'greet.test.ts',
			]);
			expect(
				chat.widgets.filter((w) => !chat.pinned.includes(w)),
			).toHaveLength(1);

			const frame = await ui.waitForFrame(
				(s) =>
					s.includes('live · file README.md') &&
					s.includes('live · file greet.test.ts') &&
					s.includes('pin ^P'),
			);

			expect(frame).toContain('^X unpin');

			// Ctrl+P pins the one left in the reply, Ctrl+X takes the newest off.
			ui.mockInput.pressKey('p', { ctrl: true });
			await until(() => chat.pinned.length === 3);
			ui.mockInput.pressKey('x', { ctrl: true });
			await until(() => chat.pinned.length === 2);
		}),
	30_000,
);

test(
	'step 3 shows the pins in a column on a wide terminal',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, '3');
			await idle(chat);
			expect(chat.pinned).toHaveLength(2);
			await ui.waitForFrame(
				(s) => s.includes('README.md') && s.includes('×'),
			);
		}, 120),
	30_000,
);

test(
	'step 4 streams thinking: a timer, then a block Ctrl+T opens',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, 'show your thinking');
			await ui.waitForFrame((s) => s.includes('Thinking… '));
			await idle(chat);

			const reply = chat.messages.at(-1)!;
			expect(reply.thinking?.text).toContain('Thinking block');
			expect(reply.thinking?.ms).toBeGreaterThan(1000);

			const closed = await ui.waitForFrame((s) =>
				s.includes('Thought for'),
			);

			expect(closed).toContain('▸');
			ui.mockInput.pressKey('t', { ctrl: true });

			const open = await ui.waitForFrame((s) =>
				s.includes('Looking at what the user asked'),
			);

			expect(open).toContain('▾');
		}),
	30_000,
);

test(
	'step 7 puts a real image in the workspace, and the model reads its header',
	() =>
		with_tour(async (ui, chat, cwd) => {
			await ask(ui, chat, 'attach an image');
			await idle(chat);
			await ui.waitForFrame((s) => s.includes('images/sample.png'));

			const bytes = await readFile(join(cwd, 'images/sample.png'));
			const data = Buffer.from(bytes);

			await chat.send('what is this', [
				{
					name: 'sample.png',
					mime: 'image/png',
					data: data.toString('base64'),
					bytes: data.length,
				},
			]);
			await ui.waitForFrame((s) => s.includes('1 x 1 pixels'));
		}),
	30_000,
);

test(
	'step 5 writes the edit at once, and step 6 says how to undo it',
	() =>
		with_tour(async (ui, chat, cwd) => {
			await ask(ui, chat, 'fix the greeting');
			await idle(chat);

			expect(
				chat.messages.at(-1)!.changes?.map((c) => c.status),
			).toEqual(['applied']);
			expect(await readFile(join(cwd, 'greet.ts'), 'utf8')).toContain(
				'Hello, ${name}!',
			);
			await ui.waitForFrame((s) => s.includes('Edited greet.ts'));

			await ask(ui, chat, 'next');
			await idle(chat);
			expect(chat.messages.at(-1)!.text).toContain(
				'I can undo step 5 for you',
			);
		}),
	30_000,
);

test(
	'step 9 samples up to 12 root files and the greeting edit preserves its line count',
	() =>
		with_tour(async (ui, chat, cwd) => {
			for (let i = 0; i < 12; i++)
				await writeFile(join(cwd, `z${i}.md`), 'sample\n');

			async function check_view() {
				await ask(ui, chat, 'make a view');
				await idle(chat);
				expect(chat.messages.at(-1)!.text).toContain(
					'up to 12 files',
				);

				const frame = await ui.waitForFrame((s) =>
					s.includes('12 files,'),
				);

				expect(frame).toMatch(/greet\.ts +3 lines/);
			}

			await check_view();
			await ask(ui, chat, 'fix the greeting');
			await idle(chat);
			expect(chat.messages.at(-1)!.changes?.[0].status).toBe(
				'applied',
			);
			await check_view();
		}, 64),
	30_000,
);

test(
	'step 10 runs a command at once and shows its block',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, 'run a command');
			await idle(chat);
			await ui.waitForFrame((s) => s.includes('▸ 1 command run'));
			ui.mockInput.pressKey('t', { ctrl: true });

			const frame = await ui.waitForFrame((s) =>
				s.includes('exit 0'),
			);

			expect(frame).toMatch(/\$ (git status --short|ls)/);
			expect(chat.messages.at(-1)!.commands?.[0]?.status).toBe(
				'done',
			);
			expect(chat.messages.at(-1)!.text).toContain(
				'A command runs at once',
			);
		}),
	30_000,
);

test(
	'step 13 points at /login, /model and the Thinking setting',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, 'use a real model');
			await idle(chat);

			const text = chat.messages.at(-1)!.text;

			for (const value of ['/login', '/model', 'Thinking', 'Ctrl+C'])
				expect(text).toContain(value);
			expect(text).toContain('That was the last step.');
			await ui.waitForFrame((s) => s.includes('/login'));
		}),
	30_000,
);

test(
	'the next tour step is suggested, and Tab takes it without sending',
	() =>
		with_tour(async (ui, chat) => {
			await ask(ui, chat, '1');
			await idle(chat);
			await until(() => chat.suggestion === tour[1].phrase);

			const offered = await ui.waitForFrame((s) =>
				s.includes(tour[1].phrase),
			);

			expect(offered).toContain('Tab take suggestion');

			const before = chat.messages.length;
			ui.mockInput.pressKey('\t');

			const taken = await ui.waitForFrame(
				(s) => !s.includes('Tab take suggestion'),
			);

			expect(taken).toContain(tour[1].phrase);
			expect(chat.suggestion).toBe('');
			expect(chat.messages.length).toBe(before);
		}),
	30_000,
);
