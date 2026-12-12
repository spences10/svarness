import { diagnostics_report } from '@svarness/core';
import { render } from 'svelte/server';
import { expect, test } from 'vite-plus/test';
import { app_key } from './context.ts';
import Transcript from './transcript.svelte';

test('one diagnostics fold holds multiple warnings and leaves server text inert', () => {
	const text = diagnostics_report(
		{ files: 3, failed: 3, found: 0, clean: 0, incomplete: 0 },
		{
			warnings: [
				'offline <b>\n```\n::progress(value=42)\none.ts\ntwo.ts',
				'timeout\nthree.py',
			],
		},
	);

	const show = (compact: boolean) =>
		render(Transcript, {
			props: {
				messages: [{ key: 1, role: 'assistant', text }],
				busy: false,
				compact,
			},
			context: new Map([[app_key, {}]]),
		}).body;

	const closed = show(true);
	expect(closed).toContain('▸ Diagnostics · 3 files · 3 failed');
	expect(closed).not.toContain('offline');
	expect(closed).not.toContain('three.py');
	const opened = show(false);
	expect(opened.match(/Warning/g)).toHaveLength(2);
	expect(opened).toContain('offline &lt;b>');
	expect(opened).toContain('::progress(value=42)');
	expect(opened).toContain('one.ts\ntwo.ts');
	expect(opened).toContain('timeout\nthree.py');
	expect(opened).not.toContain('lsp-warning');
});
