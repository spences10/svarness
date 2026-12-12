// Diagnostics for several files, for the tool and the turn-end report.
import type { DiagnosticCounts } from '@svarness/core';
import { format_diagnostics, format_incomplete } from './format.ts';
import type { LspSession } from './session.ts';

export const default_wait_ms = 1500;

const concurrency = 4;

export type FileCheck = {
	file: string;
	// clean: an empty list for the current text. found: diagnostics.
	// incomplete: nothing arrived in time, which is not a pass.
	// failed: no server, or the request failed.
	status: 'clean' | 'found' | 'incomplete' | 'failed';
	text: string;
	// A failure the user was told about before.
	quiet?: boolean;
};

async function check_file(
	session: LspSession,
	file: string,
	wait_ms: number,
): Promise<FileCheck> {
	const used = await session.use(file, async (client, uri, path) => {
		const found = await client.diagnostics(uri, wait_ms);

		if (!found)
			return {
				file: path,
				status: 'incomplete' as const,
				text: format_incomplete(path, wait_ms),
			};

		return {
			file: path,
			status: found.length ? ('found' as const) : ('clean' as const),
			text: format_diagnostics(path, found),
		};
	});

	return used.ok
		? used.value
		: {
				file,
				status: 'failed',
				text: used.message,
				quiet: used.quiet,
			};
}

export async function check_files(
	session: LspSession,
	files: readonly string[],
	wait_ms = default_wait_ms,
	signal?: AbortSignal,
): Promise<FileCheck[]> {
	const results: FileCheck[] = [];
	let next = 0;

	await Promise.all(
		Array.from(
			{ length: Math.min(concurrency, files.length) },
			async () => {
				while (next < files.length && !signal?.aborted) {
					const index = next++;

					results[index] = await check_file(
						session,
						files[index],
						wait_ms,
					);
				}
			},
		),
	);

	return results.filter(Boolean);
}

export function diagnostic_counts(
	checks: readonly FileCheck[],
): DiagnosticCounts {
	const counts = {
		files: checks.length,
		found: 0,
		clean: 0,
		failed: 0,
		incomplete: 0,
	};

	for (const check of checks) counts[check.status]++;

	return counts;
}

// One summary line, then each file. Incomplete files are counted apart, so
// the line never reads as a pass.
export function summarize(checks: readonly FileCheck[]) {
	const { files, found, clean, failed, incomplete } =
		diagnostic_counts(checks);

	const summary = [
		`Checked ${files} file(s): ${found} with diagnostics, ${clean} clean`,
		failed && `${failed} failed`,
		incomplete && `${incomplete} incomplete (not validated)`,
	]
		.filter(Boolean)
		.join(', ');

	return [summary, ...checks.map((c) => c.text)].join('\n\n');
}
