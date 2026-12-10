import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { testRender } from 'opentui-svelte';
import App from './app.svelte';
import { Settings } from './settings.svelte.ts';

const pasted = [
	'first line',
	'second line',
	'',
	'run `pnpm test` now',
	'',
	'- one',
	'- two',
	'',
	'```ts',
	'let x = 1;',
	'```',
	'',
	'::widget(id=1)',
	'',
	':::callout(kind=warning)',
	'loud',
	':::',
].join('\n');

for (const width of [50, 110])
	test(`your own message shows inline code, a fence and a list, keeps its line breaks and starts no directive (${width} columns)`, async () => {
		const chat = new Conversation({ model: { async reply() {} } });
		chat.restore([{ role: 'user', text: pasted }]);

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

		try {
			const frame = await ui.waitForFrame((s) =>
				s.includes('first line'),
			);

			const lines = frame.split('\n');

			const at = (text: string) =>
				lines.findIndex((l) => l.includes(text));

			// A single newline is a line break, not a space.
			expect(at('second line')).toBe(at('first line') + 1);

			// Inline code loses its backticks; the fence shows its code.
			expect(frame).toContain('run pnpm test now');
			expect(frame).not.toContain('`');
			expect(frame).toContain('let x = 1;');
			expect(frame).toMatch(/[-•] one/);

			// A directive the person typed stays text.
			expect(frame).toContain('::widget(id=1)');
			expect(frame).toContain(':::callout(kind=warning)');
			expect(frame).not.toContain('⚠');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	});
