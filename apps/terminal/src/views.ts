import { component_source, validate_template } from '@sth/views';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compile_component } from 'opentui-svelte/compile';
import type { Component } from 'svelte';
import { VERSION } from 'svelte/compiler';

export type ViewComponent = Component<{ data: unknown }>;

// Compiled views live here so their imports (svelte, @sth/ui, @sth/views)
// resolve from the terminal app's node_modules. Gitignored.
export const VIEW_CACHE = fileURLToPath(
	new URL('../.cache/views/', import.meta.url),
);
const RENDERER = 'opentui-svelte/renderer';

const loaded = new Map<string, Promise<ViewComponent>>();

// Validates the template again (it may come from a saved session), compiles it
// for OpenTUI, writes the module under a content hash and imports it. The file
// is rewritten whenever its contents differ, so a stale or edited file in the
// cache is never imported as is.
export function load_view(template: string): Promise<ViewComponent> {
	const checked = validate_template(template);
	if (!checked.ok)
		return Promise.reject(
			new Error(`Invalid view template: ${checked.errors[0]}`),
		);
	let source: string;
	try {
		source = component_source(template);
	} catch (error) {
		return Promise.reject(error);
	}
	const hash = createHash('sha256')
		.update(`${VERSION}\0${RENDERER}\0${source}`)
		.digest('hex')
		.slice(0, 32);
	let found = loaded.get(hash);
	if (!found) {
		found = compile_and_import(hash, source);
		loaded.set(hash, found);
		found.catch(() => loaded.delete(hash));
	}
	return found;
}

async function compile_and_import(
	hash: string,
	source: string,
): Promise<ViewComponent> {
	const file = join(VIEW_CACHE, `${hash}.js`);
	const code = compile_component(source, `view-${hash}.svelte`, {
		renderer: RENDERER,
		dev: false,
	});
	await mkdir(VIEW_CACHE, { recursive: true });
	const current = await readFile(file, 'utf8').catch(() => undefined);
	if (current !== code) {
		const temporary = `${file}.${process.pid}.tmp`;
		await writeFile(temporary, code);
		await rename(temporary, file);
	}
	const module = (await import(pathToFileURL(file).href)) as {
		default: ViewComponent;
	};
	return module.default;
}
