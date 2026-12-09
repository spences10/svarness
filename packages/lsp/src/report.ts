// The diagnostics of the files a turn changed, as markdown for the reply.
import { check_files, summarize } from './diagnostics.ts';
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
		'Language server diagnostics for the changed files:',
		'```text',
		summarize(checks).replaceAll('```', "'''"),
		'```',
	].join('\n');
}
