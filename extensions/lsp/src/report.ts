import {
	check_files,
	diagnostic_counts,
	diagnostic_sections,
} from './diagnostics.ts';
import type { LspSession } from './session.ts';

export async function report_changes(
	session: LspSession,
	files: readonly string[],
	signal: AbortSignal,
) {
	const checks = await check_files(
		session,
		files.filter((file) => session.handles(file)),
		undefined,
		signal,
	);

	if (signal.aborted || checks.every((check) => check.quiet))
		return undefined;

	return {
		counts: diagnostic_counts(checks),
		sections: diagnostic_sections(checks),
	};
}
