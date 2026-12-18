import type { ChangeReport } from '@svarness/domain/harness-api';

export const report_container = 'report';

export function report_fence(label: string, text: string) {
	let fence = '```';

	for (const [run] of text.matchAll(/`{3,}/g))
		if (run.length >= fence.length) fence = run + '`';

	return [fence + label, text, fence].join('\n');
}

export function change_report({
	summary,
	details,
	warnings = [],
}: ChangeReport) {
	return [
		`:::${report_container}`,
		report_fence('summary', summary),
		details && report_fence('text', details),
		...warnings.map((warning) =>
			[
				':::callout(kind=warning)',
				report_fence('', warning),
				':::',
			].join('\n'),
		),
		':::',
	]
		.filter(Boolean)
		.join('\n');
}
