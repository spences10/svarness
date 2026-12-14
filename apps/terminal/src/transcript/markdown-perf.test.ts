import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ReplyInput } from '@svarness/domain';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

// A wall-clock comparison flakes when the machine is loaded, so it runs
// only on request (`pnpm run test:perf`). The default suite checks the
// work per chunk instead (packages/markdown/src/document.test.ts).
const perf = process.env.SVARNESS_PERF === '1';

// The fixture is shared with the document test so docs edits cannot change either.
test.skipIf(!perf)(
	'streaming a long document in 4-character chunks renders fast',
	async () => {
		const long_text = await readFile(
			join(
				import.meta.dirname,
				'../../../../packages/markdown/src/fixtures/long.md',
			),
			'utf8',
		);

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
			await ui.waitForFrame((s) => s.includes('Working…'));
			const quarter = Math.floor(long_text.length / 4 / 4);
			const marks: number[] = [];
			const started = performance.now();
			let chunks = 0;

			for (let at = 0; at < long_text.length; at += 4) {
				if ([0, quarter, 3 * quarter].includes(chunks))
					marks.push(performance.now());
				input.on_event({
					type: 'text',
					delta: long_text.slice(at, at + 4),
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

			const tail = long_text
				.trimEnd()
				.split('\n')
				.at(-1)!
				.slice(0, 12);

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
