// New reports keep the counts in the Markdown heading. Both screens can
// use them as the fold label without parsing or repeating the per-file text.
const report_title =
	'Language server diagnostics for the changed files';

const report_prefix = `${report_title} · `;

export type DiagnosticCounts = {
	files: number;
	found: number;
	clean: number;
	failed: number;
	incomplete: number;
};

function count_labels({
	files,
	found,
	clean,
	failed,
	incomplete,
}: DiagnosticCounts) {
	return [
		`${files} ${files === 1 ? 'file' : 'files'}`,
		found && `${found} with diagnostics`,
		clean && `${clean} clean`,
		failed && `${failed} failed`,
		incomplete && `${incomplete} incomplete`,
	]
		.filter(Boolean)
		.join(' · ');
}

// Only the fence labels carry presentation. Server output and paths stay
// literal text, including in a saved transcript or the model's context.
export const diagnostics_warning = 'lsp-warning';

function diagnostic_fence(label: string, text: string) {
	let fence = '```';

	for (const [run] of text.matchAll(/`{3,}/g))
		if (run.length >= fence.length) fence = run + '`';

	return [fence + label, text, fence].join('\n');
}

export function diagnostics_report(
	counts: DiagnosticCounts,
	{ details, warnings }: { details?: string; warnings: string[] },
) {
	return [
		report_prefix + count_labels(counts),
		details && diagnostic_fence('text', details),
		...warnings.map((warning) =>
			diagnostic_fence(diagnostics_warning, warning),
		),
	]
		.filter(Boolean)
		.join('\n');
}

export function read_diagnostics_summary(
	heading: string,
	legacy_body: () => string,
) {
	// Older saved reports used the tool's wording. Ignore lookalike prose.
	const legacy = heading === `${report_title}:`;

	if (!legacy && !heading.startsWith(report_prefix)) return;

	const match = legacy
		? /^Checked (\d+) file\(s\): (\d+) with diagnostics, (\d+) clean(?:, (\d+) failed)?(?:, (\d+) incomplete \(not validated\))?\n\n/.exec(
				legacy_body(),
			)
		: /^(\d+) files?(?: · (\d+) with diagnostics)?(?: · (\d+) clean)?(?: · (\d+) failed)?(?: · (\d+) incomplete)?$/.exec(
				heading.slice(report_prefix.length),
			);

	if (!match) return;

	const [files, found, clean, failed, incomplete] = match
		.slice(1)
		.map((n) => Number(n ?? 0));

	const labels = count_labels({
		files,
		found,
		clean,
		failed,
		incomplete,
	});

	if (
		!legacy &&
		(files !== found + clean + failed + incomplete ||
			heading !== report_prefix + labels)
	)
		return;

	return `Diagnostics · ${labels}`;
}
