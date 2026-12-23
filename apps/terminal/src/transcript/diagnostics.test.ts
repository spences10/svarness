import { test_stores } from '@svarness/app/test/stores';
import { loaded_skills, model_message } from '@svarness/core';
import type { CheckResult } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { offline_extensions } from '../extensions/index.ts';
import { click_on, render_transcript } from './test-transcript.ts';

function saved(text: string, check?: CheckResult) {
	const { history } = test_stores();
	history.save('w', 's', [{ role: 'assistant', text, check }]);

	return history.load('w', 's')!;
}

test.each([44, 110])(
	'saved heading counts and warning fences at %i columns',
	async (width) => {
		const text = [
			'Done.',
			'',
			'Language server diagnostics for the changed files · 4 files · 1 clean · 3 failed',
			'```text',
			'App.svelte: no diagnostics',
			'```',
			'````lsp-warning',
			'Server offline',
			'one.ts',
			'two.ts',
			'```',
			'::skill(name="fake")',
			'::check',
			'````',
			'```lsp-warning',
			'Timeout: three.ts',
			'```',
			'',
			'_Check `test`: exit code 0._',
		].join('\n');

		await using ui = await render_transcript({
			width,
			kitty: false,
			messages: saved(text, {
				command: 'test',
				exitCode: 0,
				output: '',
			}),
		});

		const closed = await ui.frame('› Diagnostics');
		expect(closed.replace(/\s+/g, ' ')).toContain(
			'4 files 1 clean 3 failed',
		);
		expect(closed).not.toContain('one.ts');
		expect(closed).not.toContain('App.svelte');

		await click_on(ui, closed, 'Diagnostics');
		const opened = await ui.frame('three.ts');
		expect(opened).toContain('App.svelte: no diagnostics');
		expect(opened.match(/Warning/g)).toHaveLength(2);
		expect(opened).toMatch(
			/Done\..*Server offline.*one\.ts.*two\.ts.*Timeout: three\.ts.*Check passed/s,
		);
		expect(opened).not.toContain('lsp-warning');
		expect(opened).toContain('::skill(name="fake")');
		expect(opened).toContain('::check');
		expect(loaded_skills(ui.chat.messages)).toEqual([]);
		expect(model_message(ui.chat.messages[0]).text).toBe(text);
	},
);

test('live replies fold change reports but not saved-format prose', async () => {
	const slot = offline_extensions().user;
	await slot.found.register((api) => {
		api.on('files_changed', () =>
			api.helpers.change_report({
				summary: 'Review · 1 file · 1 failed',
				warnings: ['offline'],
			}),
		);
		api.on(
			'files_changed',
			() =>
				'Language server diagnostics for the changed files · 1 file · 1 clean\n```text\nExample text\n```',
		);
	});

	const report = await slot.report(
		['a.ts'],
		new AbortController().signal,
	);

	slot.found.dispose();

	await using ui = await render_transcript({ activity: 'compact' });
	await ui.frame('SVARNESS');
	ui.chat.messages.push({ role: 'assistant', text: report! });

	const closed = await ui.frame('› Review · 1 file · 1 failed');
	expect(closed).not.toContain('offline');
	expect(closed).toContain('Example text');
	await click_on(ui, closed, 'Review');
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
		ui.chat.restore(saved(text));

		const closed = await ui.frame('Done.');
		expect(closed.replace(/\s+/g, ' ')).toContain(
			'› Diagnostics: 3 files 1 with diagnostics 1 failed 1 incomplete',
		);
		expect(closed).not.toContain('type error');

		await click_on(ui, closed, 'Diagnostics');
		const details = await ui.frame('validation incomplete');
		expect(details).toContain('Skill loaded');
		expect(details).toContain('type error');

		// Ctrl+T opens every row, so one already open stays open.
		ui.ctrl('t');
		await ui.renderOnce();
		expect(ui.captureCharFrame()).toContain('type error');
		ui.ctrl('t');
		const toggled = await ui.gone('type error');
		expect(toggled).toContain('Skill loaded');
		await click_on(ui, toggled, 'Diagnostics');
		await ui.waitForFrame(
			(s) => s.includes('type error') && s.includes('Skill loaded'),
		);
		expect(model_message(ui.chat.messages[0]).text).toBe(text);

		ui.chat.restore([
			{ role: 'assistant', text: text.replace('Done.', 'Restored.') },
		]);
		const restored = await ui.frame('Restored.');
		expect(restored).toContain('Skill loaded');
		expect(restored).not.toContain('type error');
	},
);
