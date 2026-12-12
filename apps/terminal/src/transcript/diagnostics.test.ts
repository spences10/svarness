import { diagnostics_report } from '@svarness/core';
import { LspSession, report_changes } from '@svarness/lsp';
import { expect, test } from 'vite-plus/test';
import { click_on, render_transcript } from './test-transcript.ts';

test.each([44, 110])(
	'a diagnostics click opens all affected paths at %i columns',
	async (width) => {
		const text = diagnostics_report(
			{ files: 4, found: 0, clean: 1, failed: 3, incomplete: 0 },
			{
				details: 'App.svelte: no diagnostics',
				warnings: ['Server offline\none.ts\ntwo.ts\nthree.ts'],
			},
		);

		await using ui = await render_transcript({
			width,
			kitty: false,
			messages: [{ role: 'assistant', text }],
		});

		const closed = await ui.frame('▸ Diagnostics');
		expect(closed.replace(/\s+/g, ' ')).toContain(
			'4 files · 1 clean · 3 failed',
		);
		expect(closed).not.toContain('one.ts');
		expect(closed).not.toContain('App.svelte');

		await click_on(ui, closed, 'Diagnostics');
		const opened = await ui.frame('three.ts');
		expect(opened).toContain('App.svelte: no diagnostics');
		expect(opened.match(/Warning/g)).toHaveLength(1);
		expect(opened).toMatch(
			/Server offline[^]*one\.ts[^]*two\.ts[^]*three\.ts/,
		);
		expect(opened).not.toContain('lsp-warning');
	},
);

test('a generated language server report folds without hiding its failure count', async () => {
	const session = new LspSession({
		cwd: '/work',
		create_client() {
			throw new Error('offline');
		},
	});

	const report = await report_changes(
		session,
		['a.ts'],
		new AbortController().signal,
	);

	await using ui = await render_transcript({ activity: 'compact' });
	await ui.frame('SVARNESS');
	ui.chat.restore([{ role: 'assistant', text: report! }]);

	const closed = await ui.frame('▸ Diagnostics · 1 file · 1 failed');
	expect(closed).not.toContain('offline');
	await click_on(ui, closed, 'Diagnostics');
	await ui.frame('offline');
});

test.each([44, 110])(
	'saved diagnostics fold independently of other activity at %i columns',
	async (width) => {
		const text = [
			'::skill(name="review")',
			'',
			'Done.',
			'',
			'Language server diagnostics for the changed files:',
			'```text',
			'Checked 3 file(s): 1 with diagnostics, 0 clean, 1 failed, 1 incomplete (not validated)',
			'',
			'a.ts: type error',
			'b.ts: server failed',
			'c.ts: validation incomplete',
			'```',
		].join('\n');

		await using ui = await render_transcript({
			width,
			activity: 'compact',
		});

		await ui.frame('SVARNESS');
		ui.chat.restore([{ role: 'assistant', text }]);

		const closed = await ui.frame('Done.');
		expect(closed.replace(/\s+/g, ' ')).toContain(
			'▸ Diagnostics · 3 files · 1 with diagnostics · 1 failed · 1 incomplete',
		);
		expect(closed).not.toContain('type error');

		await click_on(ui, closed, 'Diagnostics');
		const details = await ui.frame('type error');
		expect(details).toContain('▸ 1 skill loaded');
		expect(details).toContain('validation incomplete');
		await click_on(ui, details, '1 skill loaded');
		await ui.frame('Skill loaded');

		ui.ctrl('t');
		const toggled = await ui.gone('type error');
		expect(toggled).not.toContain('Skill loaded');
		ui.ctrl('t');
		await ui.waitForFrame(
			(s) => s.includes('type error') && s.includes('Skill loaded'),
		);
		expect(ui.chat.messages[0].text).toBe(text);

		ui.chat.restore([
			{ role: 'assistant', text: text.replace('Done.', 'Restored.') },
		]);
		const restored = await ui.frame('Restored.');
		expect(restored).not.toContain('Skill loaded');
		expect(restored).not.toContain('type error');
	},
);
