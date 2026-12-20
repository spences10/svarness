import { folder_package } from '@svarness/app/extensions/package/store';
import { error_text } from '@svarness/core';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as v from 'valibot';
import { UserExtensions } from './registry.ts';

const script = /\.(ts|mts|js|mjs)$/;

const extension_module = v.object({
	default: v.function('It has no default export that is a function.'),
});

export type ExtensionFile = {
	file: string;
	name?: string;
};

export function extension_files(folder: string): ExtensionFile[] {
	if (!existsSync(folder)) return [];

	return readdirSync(folder, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name))
		.flatMap((entry) => {
			const path = join(folder, entry.name);

			if (entry.isFile())
				return script.test(entry.name) ? [{ file: path }] : [];

			const pkg = folder_package(path);

			if (pkg)
				return pkg.extensions.map((entry) => ({
					file: join(path, entry),
					name: pkg.name,
				}));

			const index = ['index.ts', 'index.js'].find((name) =>
				existsSync(join(path, name)),
			);

			return index ? [{ file: join(path, index) }] : [];
		});
}

const first_loaded = new Map<string, number>();

function module_url(file: string) {
	const changed = statSync(file).mtimeMs;
	const first = first_loaded.get(file) ?? changed;
	const { href } = pathToFileURL(file);

	first_loaded.set(file, first);

	return changed === first ? href : `${href}#${changed}`;
}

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
		return error_text(error);
	}
}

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

export async function load_error(
	file: string,
	cwd: string,
	config_dir: string,
	secrets: UserExtensions['secrets'],
) {
	const scratch = new UserExtensions(
		cwd,
		undefined,
		undefined,
		config_dir,
	);

	scratch.secrets = secrets;

	try {
		return await try_load(scratch, file);
	} finally {
		scratch.dispose();
	}
}
