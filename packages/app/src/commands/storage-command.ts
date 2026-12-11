import type { DatabaseSource } from '@svarness/sqlite';
import type { AppServices } from '../services.ts';
import type { StorageReport } from '../storage.ts';
import type { Choice } from './commands.ts';

const usage = 'Usage: /storage [compact]';

const source_text: Record<DatabaseSource, string> = {
	environment: 'SVARNESS_DB_PATH',
	saved: 'saved setting',
	default: 'default',
};

// 1.4 MB, 812 KB, 0 B: binary units, one decimal from MB up.
export function size_text(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;

	if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;

	if (bytes < 1024 ** 3)
		return `${(bytes / 1024 ** 2).toFixed(1)} MB`;

	return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function storage_text({
	location,
	bytes,
	rows,
}: StorageReport) {
	const width = Math.max(...rows.map((r) => r.label.length));

	return [
		`Database · ${location.path} (${source_text[location.source]})`,
		`Size on disk · ${bytes ? size_text(bytes) : 'in memory'}`,
		...rows.map(
			(r) =>
				`${r.label.padEnd(width)}  ${r.count.toLocaleString('en-US')}`,
		),
		'Limits are in F2 settings, under Storage. /storage compact shrinks the file after rows were deleted.',
	].join('\n');
}

// /storage: the database's file, size and row counts. /storage compact
// rewrites the file so deleted rows give their space back.
export function storage_notice(
	services: Pick<AppServices, 'storage'> | undefined,
	args: string,
) {
	const storage = services?.storage;

	if (!storage) throw new Error('Storage unavailable.');

	const word = args.trim();

	if (word && word !== 'compact') throw new Error(usage);

	if (!word) return storage_text(storage.report());

	try {
		const { before, after } = storage.compact();

		return `Compacted the database: ${size_text(before)} to ${size_text(after)}.`;
	} catch (error) {
		throw new Error(
			`Could not compact the database. Another svarness session may be using it; try again when it is idle. ${error instanceof Error ? error.message : ''}`.trim(),
		);
	}
}

// `compact` after `/storage `, for Tab. Undefined when there is nothing to
// complete.
export function storage_completion(draft: string) {
	const match = /^\/storage\s+(\S*)$/.exec(draft);

	if (!match || 'compact'.length === match[1].length)
		return undefined;
	const query = match[1];

	const options: Choice[] = 'compact'.startsWith(query)
		? [
				{
					id: 'compact',
					label: 'compact',
					description:
						'Rewrite the file so deleted rows free disk space',
				},
			]
		: [];

	return options.length
		? { query, options, title: '/storage' }
		: undefined;
}
