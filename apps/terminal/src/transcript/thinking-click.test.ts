import { Conversation } from '@svarness/core';
import { expect, test, vi } from 'vite-plus/test';
import { render_transcript } from './test-transcript.ts';

async function render_thinking(width: number) {
	const { promise, resolve: finish } = Promise.withResolvers<void>();

	const chat = new Conversation({
		model: {
			async reply({ on_event }) {
				on_event({ type: 'thinking', delta: '' });
				await promise;
				on_event({ type: 'text', delta: 'Done' });
			},
		},
	});

	const ui = await render_transcript({ chat, width, height: 24 });

	return {
		...ui,
		finish,
		async ask() {
			await ui.waitForFrame((s) => s.includes('SVARNESS'));
			await ui.mockInput.typeText('why');
			ui.mockInput.pressEnter();

			return ui.waitForFrame((s) => s.includes('▸ Thinking…'));
		},
	};
}

test('active thinking blocks and status share one clock until the last reader leaves', async () => {
	vi.useFakeTimers({
		toFake: ['Date', 'setInterval', 'clearInterval'],
	});

	try {
		await using narrow = await render_thinking(48);
		await using wide = await render_thinking(120);
		expect(vi.getTimerCount()).toBe(0);

		for (const ui of [narrow, wide])
			expect(await ui.ask()).toContain('Thinking… 0s');
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(1000);
		await narrow.waitForFrame((s) => s.includes('Thinking… 1s'));
		narrow.finish();
		await narrow.waitForFrame((s) => s.includes('Done'));
		expect(vi.getTimerCount()).toBe(1);
		vi.advanceTimersByTime(1000);
		await wide.waitForFrame(
			(s) => s.includes('Thinking… 2s') && s.includes('Replying… 2s'),
		);
		wide.finish();
		await wide.waitForFrame((s) => s.includes('Done'));
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.useRealTimers();
	}
});

test('clicking the Thinking header toggles it without selecting text, and waiting shows a hint', async () => {
	await using ui = await render_thinking(84);
	const lines = (await ui.ask()).split('\n');
	const row = lines.findIndex((l) => l.includes('▸ Thinking…'));

	// A double click selects a word, which the app would copy.
	const x = lines[row].indexOf('Thinking');

	await ui.mockMouse.doubleClick(x, row);
	expect(ui.renderer.hasSelection).toBe(false);
	await ui.mockMouse.click(x, row);

	const open = await ui.waitForFrame((s) =>
		s.includes('Waiting for reasoning…'),
	);

	expect(open).toContain('▾ Thinking…');
	expect(ui.renderer.hasSelection).toBe(false);
	ui.finish();
});
