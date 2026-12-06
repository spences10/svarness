import { Conversation, type ReplyInput } from '@svarness/core';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from './App.svelte';
import { Settings } from './settings.svelte';

// OpenTUI's built-in <markdown> took about 660 ms for the same 3,002 chunks.
test('streaming the README in 4-character chunks renders fast', async () => {
	const readme = await Bun.file(
		join(import.meta.dir, '../../../README.md'),
	).text();
	let input!: ReplyInput;
	let finish!: () => void;
	const chat = new Conversation({
		model: {
			reply(turn) {
				input = turn;
				return new Promise<void>((done) => {
					finish = done;
				});
			},
		},
	});
	const ui = await testRender(App, {
		width: 100,
		height: 40,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});
	try {
		await ui.mockInput.typeText('Summarize');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => s.includes('Replying…'));
		const started = performance.now();
		let chunks = 0;
		for (let at = 0; at < readme.length; at += 4) {
			input.on_event({
				type: 'text',
				delta: readme.slice(at, at + 4),
			});
			await ui.renderOnce();
			chunks++;
		}
		const elapsed = performance.now() - started;
		console.log(
			`markdown stream: ${chunks} chunks, ${elapsed.toFixed(0)} ms`,
		);
		// Per chunk, so the budget doesn't shrink as the README grows. About
		// 0.25 ms per chunk today; a quadratic re-render would be far above 1 ms.
		expect(elapsed / chunks).toBeLessThan(1);
		finish();
		await ui.waitForFrame(() => chat.phase === 'idle');
		const tail = readme.trimEnd().split('\n').at(-1)!.slice(0, 12);
		expect(await ui.waitForFrame((s) => s.includes(tail))).toContain(
			tail,
		);
	} finally {
		await ui.dispose();
		chat.dispose();
	}
}, 30_000);
