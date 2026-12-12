import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation, diagnostics_report } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

test.each([44, 110])(
	'a diagnostics click opens all affected paths at %i columns',
	async (width) => {
		const conversation = new Conversation({
			model: { async reply() {} },
		});

		const text = diagnostics_report(
			{ files: 4, found: 0, clean: 1, failed: 3, incomplete: 0 },
			{
				details: 'App.svelte: no diagnostics',
				warnings: ['Server offline\none.ts\ntwo.ts\nthree.ts'],
			},
		);

		conversation.restore([{ role: 'assistant', text }]);

		const ui = await testRender(App, {
			width,
			height: 40,
			props: {
				conversation,
				mode: 'Offline fixture',
				settings: new Settings(),
			},
		});

		try {
			const closed = await ui.waitForFrame((frame) =>
				frame.includes('▸ Diagnostics'),
			);

			expect(closed.replace(/\s+/g, ' ')).toContain(
				'4 files · 1 clean · 3 failed',
			);
			expect(closed).not.toContain('one.ts');
			expect(closed).not.toContain('App.svelte');
			const rows = closed.split('\n');
			const y = rows.findIndex((row) => row.includes('Diagnostics'));
			await ui.mockMouse.click(rows[y].indexOf('Diagnostics'), y);

			const opened = await ui.waitForFrame((frame) =>
				frame.includes('three.ts'),
			);

			expect(opened).toContain('App.svelte: no diagnostics');
			expect(opened.match(/Warning/g)).toHaveLength(1);
			expect(opened).toMatch(
				/Server offline[^]*one\.ts[^]*two\.ts[^]*three\.ts/,
			);
			expect(opened).not.toContain('lsp-warning');
		} finally {
			await ui.dispose();
			conversation.dispose();
		}
	},
);
