import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

const run = {
	cwd: '/work',
	status: 'done' as const,
	output: '',
	started_at: 1000,
	ended_at: 2000,
};

const report: ChatMessage[] = [
	{
		role: 'user',
		text: '[Team message m1: a result from agent "a".]\nFindings: two bugs.',
		commands: [
			{ ...run, command: 'pnpm run lint', exit_code: 0 },
			{ ...run, command: 'pnpm run test', exit_code: 1 },
		],
	},
	{ role: 'assistant', text: 'Thanks.' },
];

for (const width of [60, 110])
	test(`a teammate's report shows its text and one collapsed command row that a click opens (${width} columns)`, async () => {
		const chat = new Conversation({ model: { async reply() {} } });
		chat.restore(report);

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
				s.includes('2 commands run'),
			);

			expect(frame).toContain('Findings: two bugs.');
			expect(frame).toContain('2 commands run, 1 failed');
			expect(frame).not.toContain('::command');
			expect(frame).not.toContain('pnpm run lint');

			const lines = frame.split('\n');
			const row = lines.findIndex((l) => l.includes('2 commands'));

			await ui.mockMouse.click(lines[row].indexOf('2 commands'), row);

			const open = await ui.waitForFrame((s) =>
				s.includes('pnpm run lint'),
			);

			expect(open).toContain('pnpm run lint - exit 0');
			expect(open).toContain('pnpm run test - exit 1');
			expect(open).not.toContain('::command');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	});
