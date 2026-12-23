import type { ChangeReport } from '@svarness/domain/harness-api';
import { transcript_lines } from '../markers.ts';

export const report_container = 'report';

function report_fence(label: string, text: string) {
	let fence = '```';

	for (const [run] of text.matchAll(/`{3,}/g))
		if (run.length >= fence.length) fence = run + '`';

	return [fence + label, text, fence].join('\n');
}

export function change_report({
	summary,
	details,
	warnings = [],
	for_model,
}: ChangeReport) {
	return [
		`:::${report_container}${for_model ? `(model="${for_model.replace(/["\s]+/g, ' ').trim()}")` : ''}`,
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

const brief_report = new RegExp(
	`^:::${report_container}\\(model="([^"]+)"\\)$`,
);

/** Reply text for the model, with the line a report has for it instead of its details. */
export function brief_reports(text: string) {
	if (!text.includes(`:::${report_container}(`)) return text;
	const lines = transcript_lines(text);
	const kept: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		const brief = brief_report.exec(lines[i])?.[1];

		if (!brief) {
			kept.push(lines[i]);
			continue;
		}

		let depth = 1;

		while (depth && ++i < lines.length) {
			if (lines[i] === ':::') depth--;
			else if (/^:::\w/.test(lines[i])) depth++;
		}

		kept.push(`[${brief}]`);
	}

	return kept.join('\n');
}
