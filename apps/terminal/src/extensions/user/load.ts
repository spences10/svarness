// Finds and loads the user's own extension files. Node imports a .ts
// file as it is, so there is no build step.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as v from 'valibot';
import type { UserExtensions } from './registry.ts';

const script = /\.(ts|mts|js|mjs)$/;

// What an extension file must export.
const extension_module = v.object({
	default: v.function('It has no default export that is a function.'),
});

/**
 * The extension files of a folder, by name: each script in it, and the
 * `index` script of each folder in it. Empty when there is no folder.
 */
export function extension_files(folder: string): string[] {
	if (!existsSync(folder)) return [];

	return readdirSync(folder, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name))
		.flatMap((entry) => {
			const path = join(folder, entry.name);

			if (entry.isFile())
				return script.test(entry.name) ? [path] : [];

			const index = ['index.ts', 'index.js'].find((name) =>
				existsSync(join(path, name)),
			);

			return index ? [join(path, index)] : [];
		});
}

/**
 * Loads each file and calls its default export with the API. A file that
 * fails is recorded with the reason, and the others still load.
 */
export async function load_extensions(
	into: UserExtensions,
	files: readonly string[],
) {
	for (const file of files) {
		if (into.loaded.includes(file)) continue;

		try {
			const loaded = v.parse(
				extension_module,
				await import(pathToFileURL(file).href),
			);

			await loaded.default(into.api());
			into.loaded.push(file);
		} catch (error) {
			into.failed.push({
				file,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}
}
