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

export const diagnostics_heading = (counts: DiagnosticCounts) =>
	report_prefix + count_labels(counts);

export function read_diagnostics_summary(
	heading: string,
	legacy_body: () => string,
) {
	if (heading.startsWith(report_prefix))
		return `Diagnostics · ${heading.slice(report_prefix.length)}`;

	// Older saved reports used the tool's wording. Unknown formats stay visible.
	if (heading !== `${report_title}:`) return undefined;

	const match =
		/^Checked (\d+) file\(s\): (\d+) with diagnostics, (\d+) clean(?:, (\d+) failed)?(?:, (\d+) incomplete \(not validated\))?\n\n/.exec(
			legacy_body(),
		);

	if (!match) return undefined;

	const [, files, found, clean, failed = '0', incomplete = '0'] =
		match;

	const labels = count_labels({
		files: Number(files),
		found: Number(found),
		clean: Number(clean),
		failed: Number(failed),
		incomplete: Number(incomplete),
	});

	return `Diagnostics · ${labels}`;
}
