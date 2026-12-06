import { Conversation, type ReplyInput } from '@svarness/core';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { Settings } from './settings.svelte';

// A wall-clock comparison flakes when the machine is loaded, so it runs
// only on request (`bun run test:perf`). The default suite checks the
// work per chunk instead (packages/markdown/src/document.test.ts).
const perf = process.env.SVARNESS_PERF === '1';

// OpenTUI's built-in <markdown> took about 660 ms for the same 3,002 chunks.
test.skipIf(!perf)(
	'streaming the README in 4-character chunks renders fast',
	async () => {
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
			const quarter = Math.floor(readme.length / 4 / 4);
			const marks: number[] = [];
			const started = performance.now();
			let chunks = 0;

			for (let at = 0; at < readme.length; at += 4) {
				if ([0, quarter, 3 * quarter].includes(chunks))
					marks.push(performance.now());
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
			marks.push(started + elapsed);
			// Compare the last quarter of the stream with the first. Machine load
			// slows both alike, so unlike a fixed time budget the ratio holds under
			// load; a re-render that grows with the text would push it far above 3.
			const first = marks[1] - marks[0];
			const last = marks[3] - marks[2];
			expect(last / first).toBeLessThan(3);
			finish();
			await ui.waitForFrame(() => chat.phase === 'idle');
			const tail = readme.trimEnd().split('\n').at(-1)!.slice(0, 12);
			expect(
				await ui.waitForFrame((s) => s.includes(tail)),
			).toContain(tail);
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
	30_000,
);
