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
} from '@svarness/local';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

// app.test.ts walks the whole tour. Start a fresh step here for interactions
// that need a clean transcript, streaming output or a real shell.
async function with_step(
	prompt: string,
	run: (ui: Awaited<ReturnType<typeof testRender>>) => Promise<void>,
) {
	const demo = await create_demo();

	const chat = new Conversation({
		model: demo.model,
		sources: create_local_sources({
			cwd: demo.cwd,
			read: demo.tools.read,
		}),
		shell: create_command_runner({ cwd: demo.cwd }),
	});

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 84,
			height: 60,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline demo',
				settings: new Settings(),
				cwd: demo.cwd,
			},
		}),
	);

	try {
		await ui.mockInput.typeText(prompt);
		ui.mockInput.pressEnter();
		await run(ui);
	} finally {
		await ui.dispose();
		chat.dispose();
		await demo.cleanup();
	}
}

test('steps past nine are matched by number, "step N" and phrase', () => {
	expect(tour.length).toBeGreaterThan(9);
	expect(numbered_step(String(tour.length))).toBe(tour.length);
	expect(numbered_step(`Step ${tour.length}.`)).toBe(tour.length);
	expect(numbered_step('step 10)')).toBe(10);
	expect(numbered_step(String(tour.length + 1))).toBeUndefined();
	expect(numbered_step('0')).toBeUndefined();
	expect(numbered_step('1 2')).toBeUndefined();

	for (const [i, step] of tour.entries()) {
		expect(worded_step(step.phrase)).toBe(i + 1);
		expect(worded_step(step.title)).toBe(i + 1);
	}
});

test(
	'Ctrl+P pins the third widget and Ctrl+X returns it to the reply',
	() =>
		with_step('pin the widgets', async (ui) => {
			const frame = await ui.waitForFrame((s) =>
				s.includes('Next: step 4'),
			);

			expect(frame).toContain('live · file README.md');
			expect(frame).toContain('live · file greet.test.ts');
			expect(frame).toContain('pin ^P');
			expect(frame).toContain('^X unpin');

			ui.resize(120, 60);
			await ui.waitForFrame((s) =>
				/live · file README\.md.*×/.test(s),
			);
			ui.mockInput.pressKey('p', { ctrl: true });
			await ui.waitForFrame((s) =>
				/live · file greet\.ts.*×/.test(s),
			);
			ui.mockInput.pressKey('x', { ctrl: true });

			const ended = await ui.waitForFrame((s) =>
				s.includes('ended · file greet.ts'),
			);

			expect(ended).toContain('live · file README.md');
			expect(ended).toContain('live · file greet.test.ts');
		}),
	30_000,
);

test(
	'step 4 streams thinking: a timer, then a block Ctrl+T opens',
	() =>
		with_step('show your thinking', async (ui) => {
			await ui.waitForFrame((s) => s.includes('Thinking… '));
			await ui.waitForFrame((s) => /▸ Thought for [1-9]/.test(s));
			ui.mockInput.pressKey('t', { ctrl: true });

			const open = await ui.waitForFrame((s) =>
				s.includes('They want to see the Thinking block'),
			);

			expect(open).toContain('▾');
			expect(open).toContain('Looking at what the user asked');
		}),
	30_000,
);

test(
	'step 10 runs a command at once and shows its block',
	() =>
		with_step('run a command', async (ui) => {
			const closed = await ui.waitForFrame((s) =>
				s.includes('Next: step 11'),
			);

			expect(closed).toMatch(/Ran \$ (git status --short|ls) exit 0/);
			expect(closed).toContain('A command runs at once');
			expect(closed).toContain('▸ Ran codemode');
			ui.mockInput.pressKey('o', { ctrl: true });

			const open = await ui.waitForFrame((s) =>
				s.includes('"entries":'),
			);

			expect(open).toContain('const files = await tools.list');
		}),
	30_000,
);
