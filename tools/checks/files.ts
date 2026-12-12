import { existsSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';

export const test_file = /\.(test|spec)\.[jt]sx?$/;

// Files a model edits during an eval, not the project's own code.
export const eval_fixture = /^packages\/eval\/cases\/.+\/fixture\//;

const ignored = new Set([
	'node_modules',
	'.git',
	'.svelte-kit',
	'build',
	'dist',
	'coverage',
	'test-results',
	'playwright-report',
]);

/** Every file under a directory, without dependencies and build output. */
export function all_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			return entry.isDirectory() ? all_files(path) : [path];
		},
	);
}

export function source_files(directory: string): string[] {
	if (!existsSync(directory)) return [];

	return readdirSync(directory, { withFileTypes: true }).flatMap(
		(entry) => {
			if (ignored.has(entry.name)) return [];
			const path = resolve(directory, entry.name);

			if (entry.isDirectory()) return source_files(path);

			return ['.ts', '.tsx', '.js', '.jsx', '.svelte'].includes(
				extname(path),
			)
				? [path]
				: [];
		},
	);
}
