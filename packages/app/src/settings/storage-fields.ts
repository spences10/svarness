import {
	database_location,
	save_database_path,
	saved_database_path,
	type DatabaseLocation,
	type DatabaseSource,
} from '@svarness/sqlite';
import type { Field } from './settings.svelte.ts';

export type StorageText = 'database_path';

// The database in use and the saved path kept beside it. The path is not a
// row of the database it names, so it is read from and saved to config.json
// (packages/sqlite/src/location.ts).
export type DatabaseView = {
	location: DatabaseLocation;
	// The path saved in config.json, when there is one.
	saved?: string;
	// Saves the path, or clears it for undefined. Returns the absolute path
	// saved. Throws for a relative one.
	save(path: string | undefined): string | undefined;
};

// The view of the database this process opened at `location`.
export function database_view(
	location: DatabaseLocation = database_location(),
): DatabaseView {
	return {
		location,
		saved: saved_database_path(),
		save: (path) => {
			save_database_path(path);

			return saved_database_path();
		},
	};
}

const source_label: Record<DatabaseSource, string> = {
	environment: 'the SVARNESS_DB_PATH environment variable',
	saved: 'the saved setting',
	default: 'the default',
};

// The rows of the settings panel for where svarness keeps its data. Read
// before the database opens, so a change takes effect on /reload or restart.
export const storage_fields: readonly Field[] = [
	{
		key: 'database_path',
		label: 'Database file',
		hint: 'Where sessions, settings and logs are kept. Used from /reload or the next start; the current file is not moved or copied. SVARNESS_DB_PATH overrides it.',
		kind: 'text',
		placeholder: 'default',
	},
];

// What the panel shows under a row: the database in use and where its
// path came from, after the row's own hint.
export function database_hint(view: DatabaseView | undefined) {
	if (!view) return '';

	const { path, source } = view.location;

	return ` In use: ${path}, from ${source_label[source]}.`;
}
