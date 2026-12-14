import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

const compacted: ChatMessage[] = [
	{ role: 'user', text: 'first question' },
	{ role: 'assistant', text: 'first answer' },
	{
		role: 'user',
		text: 'second question',
		compaction: {
			summary: '## Goal\nSpeed up the query.',
			turns: 1,
			tokens_before: 84_000,
			tokens_after: 9000,
			created_at: 1,
			files: [],
			skills: [],
			widgets: [],
		},
	},
	{ role: 'assistant', text: 'second answer' },
];

for (const width of [60, 110])
	test(`the compaction card sits above the kept turn and a click opens the summary (${width} columns)`, async () => {
		const chat = new Conversation({ model: { async reply() {} } });
		chat.restore(compacted);

		const ui = await testRender(App, {
			width,
			height: 30,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline fixture',
				settings: new Settings(),
			},
		});

		try {
			const frame = await ui.waitForFrame((s) =>
				s.includes('Compacted 1 turn'),
			);

			const lines = frame.split('\n');

			const card = lines.findIndex((l) =>
				l.includes('Compacted 1 turn'),
			);

			expect(lines[card]).toContain(
				'▸ Compacted 1 turn · 84k → 9.0k tokens',
			);
			expect(card).toBeGreaterThan(
				lines.findIndex((l) => l.includes('first answer')),
			);
			expect(card).toBeLessThan(
				lines.findIndex((l) => l.includes('second question')),
			);
			expect(frame).not.toContain('Speed up the query.');

			await ui.mockMouse.click(
				lines[card].indexOf('Compacted'),
				card,
			);

			const open = await ui.waitForFrame((s) =>
				s.includes('Speed up the query.'),
			);

			expect(open).toContain('▾ Compacted 1 turn');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	});
