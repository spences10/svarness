// The diagnostics of the files a turn changed, as markdown for the reply.
import { diagnostics_report } from '@svarness/core';
import {
	check_files,
	diagnostic_counts,
	diagnostic_sections,
} from './diagnostics.ts';
import type { LspSession } from './session.ts';

// Undefined when no changed file has a language server, or when the only
// news is a server that was reported before.
export async function report_changes(
	session: LspSession,
	files: readonly string[],
	signal: AbortSignal,
): Promise<string | undefined> {
	const checks = await check_files(
		session,
		files.filter((file) => session.handles(file)),
		undefined,
		signal,
	);

	if (signal.aborted || checks.every((check) => check.quiet))
		return undefined;

	return diagnostics_report(
		diagnostic_counts(checks),
		diagnostic_sections(checks),
	);
}
