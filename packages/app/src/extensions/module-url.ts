import { realpathSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Loaded = { changed: number; imports: Set<string> };

// Node keeps a module for as long as the process runs, by its URL.
const loaded = new Map<string, Loaded>();
const entries = new Map<string, string>();
const own_file = /^(\.{0,2}\/|file:)/;
let reloads = 0;

const changed_at = (url: string) =>
	statSync(fileURLToPath(url), { throwIfNoEntry: false })?.mtimeMs ??
	-1;

function track(url: string) {
	if (!loaded.has(url))
		loaded.set(url, {
			changed: changed_at(url),
			imports: new Set(),
		});
}

registerHooks({
	resolve(specifier, context, next) {
		const parent = loaded.get(context.parentURL ?? '');

		if (
			!parent ||
			!own_file.test(specifier) ||
			!context.conditions.includes('import')
		)
			return next(specifier, context);

		try {
			const found = next(specifier, context);

			if (!found.url.startsWith('file:')) return found;
			const url = new URL(found.url);
			url.hash = new URL(context.parentURL!).hash;
			track(url.href);
			parent.imports.add(url.href);

			return { ...found, url: url.href };
		} catch (error) {
			// The missing file may exist by the next reload.
			parent.changed = Number.NaN;
			throw error;
		}
	},
});

function is_stale(entry: string) {
	const seen = new Set([entry]);

	for (const url of seen) {
		const file = loaded.get(url);

		if (!file) continue;

		if (file.changed !== changed_at(url)) return true;

		for (const child of file.imports) seen.add(child);
	}

	return false;
}

/** A new URL when the file, or a file it imports by path, has changed. */
export function module_url(file: string) {
	const { href } = pathToFileURL(realpathSync(file));
	const last = entries.get(href);

	if (last && !is_stale(last)) return last;
	const url = last ? `${href}#${++reloads}` : href;

	entries.set(href, url);
	track(url);

	return url;
}
