import { format_diagnostics, format_incomplete } from './format.ts';
import type { Diagnostic } from './protocol.ts';
import { language_of } from './servers.ts';
import type { LspSession } from './session.ts';

export const default_wait_ms = 1500;

const concurrency = 4;

/** How a file's check ended, as both the text and the data name it. */
export const check_statuses = [
	'clean',
	'found',
	'incomplete',
	'failed',
] as const;

export type CheckStatus = (typeof check_statuses)[number];

export type FileCheck = {
	file: string;
	status: CheckStatus;
	text: string;
	quiet?: boolean;
	unavailable?: string;
	/** The server's own list, as received. Absent when it sent nothing in time. */
	diagnostics?: readonly Diagnostic[];
	/** The language server that answered, or would have answered. */
	server?: string;
	/** The wait this file used, so a caller can tell how hard it tried. */
	wait_ms: number;
};

async function check_file(
	session: LspSession,
	file: string,
	wait_ms: number,
): Promise<FileCheck> {
	const server = language_of(session.resolve(file));

	const used = await session.use(file, async (client, uri, path) => {
		const found = await client.diagnostics(uri, wait_ms);

		if (!found)
			return {
				file: path,
				status: 'incomplete' as const,
				text: format_incomplete(path, wait_ms),
				server,
				wait_ms,
			};

		return {
			file: path,
			status: found.length ? ('found' as const) : ('clean' as const),
			text: format_diagnostics(path, found),
			diagnostics: found,
			server,
			wait_ms,
		};
	});

	return used.ok
		? used.value
		: {
				file,
				status: 'failed',
				text: used.message,
				quiet: used.quiet,
				unavailable: used.unavailable,
				server,
				wait_ms,
			};
}

export async function check_files(
	session: LspSession,
	paths: readonly string[],
	wait_ms = default_wait_ms,
	signal?: AbortSignal,
): Promise<FileCheck[]> {
	const files = [
		...new Set(paths.map((path) => session.resolve(path))),
	];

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

export function diagnostic_counts(checks: readonly FileCheck[]) {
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

export function diagnostic_sections(checks: readonly FileCheck[]) {
	const groups = Map.groupBy(checks, (check) => check.unavailable);

	const details = groups
		.get(undefined)
		?.map((check) => check.text)
		.join('\n\n');

	groups.delete(undefined);

	const warnings = Array.from(groups.values(), (group) => {
		const reason = group.find((check) => !check.quiet) ?? group[0];

		return [reason.text, ...group.map((check) => check.file)].join(
			'\n',
		);
	});

	return { details, warnings };
}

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

	const { details, warnings } = diagnostic_sections(checks);

	return [summary, details, ...warnings].filter(Boolean).join('\n\n');
}
