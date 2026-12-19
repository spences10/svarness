import type { DiagnosticCounts } from '@svarness/domain/harness-api';
import { change_report } from './change-report.ts';
import { transcript_lines } from './markers.ts';

const title = 'Language server diagnostics for the changed files';
const detail_fence = /^`{3,}text\n(.*)\n`{3,}$/s;
const warning_fence = /^`{3,}lsp-warning\n(.*)\n`{3,}$/s;

export function legacy_diagnostics_summary({
	files,
	found,
	clean,
	failed,
	incomplete,
}: DiagnosticCounts) {
	return [
		'Diagnostics',
		`${files} ${files === 1 ? 'file' : 'files'}`,
		found && `${found} with diagnostics`,
		clean && `${clean} clean`,
		failed && `${failed} failed`,
		incomplete && `${incomplete} incomplete`,
	]
		.filter(Boolean)
		.join(' · ');
}

function saved_summary(heading: string, details?: string) {
	const checked = heading === `${title}:`;

	const match = checked
		? /^Checked (\d+) file\(s\): (\d+) with diagnostics, (\d+) clean(?:, (\d+) failed)?(?:, (\d+) incomplete \(not validated\))?\n\n/.exec(
				details ?? '',
			)
		: /^ · (\d+) files?(?: · (\d+) with diagnostics)?(?: · (\d+) clean)?(?: · (\d+) failed)?(?: · (\d+) incomplete)?$/.exec(
				heading.slice(title.length),
			);

	if (!match) return;

	const [files, found, clean, failed, incomplete] = match
		.slice(1)
		.map((n) => Number(n ?? 0));

	const summary = legacy_diagnostics_summary({
		files,
		found,
		clean,
		failed,
		incomplete,
	});

	if (
		checked ||
		(files === found + clean + failed + incomplete &&
			heading === summary.replace('Diagnostics', title))
	)
		return summary;
}

export function restored_report_display(text: string) {
	if (!text.includes(title)) return;
	const lines = transcript_lines(text);
	let changed = false;

	for (let i = 0; i < lines.length; i++) {
		if (!lines[i].startsWith(title) || lines[i - 1]?.trim()) continue;
		const details = detail_fence.exec(lines[i + 1])?.[1];
		const summary = saved_summary(lines[i], details);

		if (!summary) continue;
		const warnings: string[] = [];
		let end = i + (details === undefined ? 1 : 2);

		for (; end < lines.length; end++) {
			const warning = warning_fence.exec(lines[end]);

			if (!warning) break;
			warnings.push(warning[1]);
		}

		if (!details && !warnings.length) continue;
		const report = change_report({ summary, details, warnings });
		lines.splice(i, end - i, report);
		changed = true;
	}

	if (changed) return lines.join('\n');
}
