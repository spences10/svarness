import { Conversation } from '@svarness/core';
import {
	create_command_runner,
	create_local_sources,
	run_check,
} from '@svarness/local';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { create_demo } from './demo.ts';
import { numbered_step, tour, worded_step } from './demo/tour.ts';
import { Settings } from './settings.svelte.ts';
import { retry_frame_waits } from './test-frames.ts';
import { readFile } from 'node:fs/promises';

// The tour in the real app, with a real shell, over a model that is only
// scripted.
async function with_tour(
	mode: 'auto' | 'ask',
	run: (
		ui: Awaited<ReturnType<typeof testRender>>,
		chat: Conversation,
		cwd: string,
		outside: string,
	) => Promise<void>,
	width = 84,
) {
	const demo = await create_demo();

	const chat = new Conversation({
		model: demo.model,
		writer: demo.tools.writer,
		checker: (argv, signal) => run_check(demo.cwd, argv, signal),
		check: () => demo.check,
		mode,
		sources: create_local_sources({
			cwd: demo.cwd,
			read: demo.tools.read,
			check: () => demo.check,
		}),
		shell: create_command_runner({ cwd: demo.cwd }),
	});

	demo.bind(chat);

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
		await run(ui, chat, demo.cwd, demo.outside);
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
	expect(numbered_step('Step 15.')).toBe(15);
	expect(numbered_step('step 10)')).toBe(10);
	expect(numbered_step('16')).toBeUndefined();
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
		with_tour('auto', async (ui, chat) => {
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
		with_tour('auto', async (ui, chat) => {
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
		with_tour(
			'auto',
			async (ui, chat) => {
				await ask(ui, chat, '3');
				await idle(chat);
				expect(chat.pinned).toHaveLength(2);
				await ui.waitForFrame(
					(s) => s.includes('README.md') && s.includes('×'),
				);
			},
			120,
		),
	30_000,
);

test(
	'step 4 streams thinking: a timer, then a block Ctrl+T opens',
	() =>
		with_tour('auto', async (ui, chat) => {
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
	'step 8 puts a real image in the workspace, and the model reads its header',
	() =>
		with_tour('auto', async (ui, chat, cwd) => {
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
	'step 11 reviews an outside write in auto mode, then refuses the denylisted file',
	() =>
		with_tour('auto', async (ui, chat, _cwd, outside) => {
			const notes = join(outside, 'notes.txt');
			await ask(ui, chat, 'outside the project');
			await until(() => chat.pending?.path === notes);
			expect(chat.mode).toBe('auto');

			const review = await ui.waitForFrame((s) =>
				s.includes('[Enter Apply]'),
			);

			expect(review).toContain('(outside the project');
			ui.mockInput.pressEnter();
			await idle(chat);

			expect(await readFile(notes, 'utf8')).toContain(
				'Added by the tour.',
			);

			const frame = await ui.waitForFrame((s) =>
				s.includes('Cannot read .env: it is not readable by policy.'),
			);

			// The listing in the reply leaves .env out.
			expect(chat.messages.at(-1)!.text).toContain('greet.ts');
			expect(frame).not.toContain('API_KEY');
		}),
	30_000,
);

test(
	'step 11 leaves the outside file alone when the review is declined',
	() =>
		with_tour('auto', async (ui, chat, _cwd, outside) => {
			await ask(ui, chat, '11');
			await until(() => chat.pending !== undefined);
			ui.mockInput.pressEscape();
			await idle(chat);

			expect(await readFile(join(outside, 'notes.txt'), 'utf8')).toBe(
				'Notes kept outside the project folder.\n',
			);
			await ui.waitForFrame((s) => s.includes('declined'));
		}),
	30_000,
);

test(
	'step 12 runs a command, shows its block, and waits for review in ask mode',
	() =>
		with_tour('auto', async (ui, chat) => {
			await ask(ui, chat, 'run a command');
			await idle(chat);

			const frame = await ui.waitForFrame((s) =>
				s.includes('exit 0'),
			);

			expect(frame).toMatch(/\$ (git status --short|ls)/);
			expect(chat.messages.at(-1)!.commands?.[0]?.status).toBe(
				'done',
			);

			chat.mode = 'ask';
			await ask(ui, chat, '12');
			await until(() => chat.pending_command !== undefined);

			const review = await ui.waitForFrame((s) =>
				s.includes('[Enter Run]'),
			);

			expect(review).toContain('Run command in');
			ui.mockInput.pressEnter();
			await idle(chat);
			expect(chat.messages.at(-1)!.commands?.[0]?.status).toBe(
				'done',
			);
		}),
	30_000,
);

test(
	'step 15 points at /login, /model and the Thinking setting',
	() =>
		with_tour('auto', async (ui, chat) => {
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
		with_tour('auto', async (ui, chat) => {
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
