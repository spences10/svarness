// Finds and loads the user's own extension files. Node imports a .ts
// file as it is, so there is no build step.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as v from 'valibot';
import { UserExtensions } from './registry.ts';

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

// When each file was first loaded in this process, by its changed time.
const first_loaded = new Map<string, number>();

// Node keeps a loaded module by its URL, and /reload runs in this same
// process: a file changed since it was first loaded gets a new URL.
function module_url(file: string) {
	const changed = statSync(file).mtimeMs;
	const first = first_loaded.get(file) ?? changed;
	const { href } = pathToFileURL(file);

	first_loaded.set(file, first);

	return changed === first ? href : `${href}#${changed}`;
}

// Loads one file into `into`. Undefined when it loaded; otherwise why not.
async function try_load(
	into: UserExtensions,
	file: string,
): Promise<string | undefined> {
	try {
		const loaded = v.parse(
			extension_module,
			await import(module_url(file)),
		);

		await into.register(async (api) => {
			await loaded.default(api);
		}, file);

		return undefined;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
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

		if (into.signal.aborted) break;
		const error = await try_load(into, file);

		if (into.signal.aborted) break;

		if (error === undefined) into.loaded.push(file);
		else into.failed.push({ file, error });
	}
}

/**
 * Whether a file as it is now would load, tried into a scratch registry
 * that nothing reads. Undefined when it would; otherwise why not.
 */
export async function load_error(
	file: string,
	cwd: string,
	config_dir: string,
) {
	const scratch = new UserExtensions(
		cwd,
		undefined,
		undefined,
		config_dir,
	);

	try {
		return await try_load(scratch, file);
	} finally {
		scratch.dispose();
	}
}
