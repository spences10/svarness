// The diagnostics of the files a turn changed, as markdown for the reply.
import { diagnostics_heading } from '@svarness/core';
import { check_files, diagnostic_counts } from './diagnostics.ts';
import type { LspSession } from './session.ts';

// Undefined when no changed file has a language server, or when the only
// news is a server that was reported before.
export async function report_changes(
	session: LspSession,
	files: readonly string[],
	signal: AbortSignal,
): Promise<string | undefined> {
	const handled = [
		...new Set(files.map((f) => session.resolve(f))),
	].filter((file) => session.handles(file));

	if (!handled.length) return undefined;

	const checks = (
		await check_files(session, handled, undefined, signal)
	).filter((check) => !check.quiet);

	if (!checks.length || signal.aborted) return undefined;

	return [
		diagnostics_heading(diagnostic_counts(checks)),
		'```text',
		checks
			.map((check) => check.text)
			.join('\n\n')
			.replaceAll('```', "'''"),
		'```',
	].join('\n');
}
