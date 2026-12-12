import { diagnostics_report } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { transcript } from './test/transcript.ts';

test('legacy diagnostics fold only the report, not similar prose or code', () => {
	const heading =
		'Language server diagnostics for the changed files:';

	const detail = 'a.ts: no diagnostics';

	const report = [
		heading,
		'```text',
		'Checked 1 file(s): 0 with diagnostics, 1 clean',
		'',
		detail,
		'```',
	].join('\n');

	const closed = transcript({ text: `Done.\n\n${report}` });
	expect(closed).toContain('▸ Diagnostics · 1 file · 1 clean');
	expect(closed).toContain('aria-expanded="false"');
	expect(closed).toContain('Done.');
	expect(closed).not.toContain(heading);
	expect(closed).not.toContain(detail);

	const full = transcript({ text: report }, false);
	expect(full).toContain(heading);
	expect(full).toContain(detail);

	for (const text of [
		report.replace(heading, 'Example:'),
		report.replace(':', ' · example'),
		report.replace(heading, `${heading} example`),
		report.replace(heading, `\`${heading}\``),
		`~~~~md\n${report}\n~~~~`,
	])
		expect(transcript({ text })).toContain(detail);

	const example = [heading, '```text', 'Example', '```'].join('\n');
	expect(transcript({ text: example })).toContain('Example');
});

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

	const closed = transcript({ text });
	expect(closed).toContain('▸ Diagnostics · 3 files · 3 failed');
	expect(closed).not.toContain('offline');
	expect(closed).not.toContain('three.py');

	const opened = transcript({ text }, false);
	expect(opened.match(/Warning/g)).toHaveLength(2);
	expect(opened).toContain('offline &lt;b>\n```');
	expect(opened).toContain('::progress(value=42)');
	expect(opened).toContain('one.ts\ntwo.ts');
	expect(opened).toContain('timeout\nthree.py');
	expect(opened).not.toContain('lsp-warning');
});
