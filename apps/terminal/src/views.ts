import { state_dir } from '@svarness/sqlite';
import * as ui from '@svarness/ui';
import Callout from '@svarness/ui/view-callout.svelte';
import Chart from '@svarness/ui/view-chart.svelte';
import Cut from '@svarness/ui/view-cut.svelte';
import Link from '@svarness/ui/view-link.svelte';
import Progress from '@svarness/ui/view-progress.svelte';
import Tree from '@svarness/ui/view-tree.svelte';
import { component_source, validate_template } from '@svarness/views';
import {
	link_view,
	view_modules,
	type ViewModules,
} from '@svarness/views/link';
import * as runtime from '@svarness/views/runtime';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile_component } from 'opentui-svelte/compile';
import renderer from 'opentui-svelte/renderer';
import type { Component } from 'svelte';
import 'svelte/internal/disclose-version';
import 'svelte/internal/flags/custom-renderer';
import * as svelte_client from 'svelte/internal/client';
import { VERSION } from 'svelte/compiler';
import { invalid_view_template_text } from '@svarness/presentation';

export type ViewComponent = Component<{ data: unknown }>;

// What a compiled view may import: the instances this process already runs,
// so a view shares the app's Svelte runtime and primitives whether the app
// runs from source or from the published bundle (see link_view).
const modules: ViewModules = {
	'opentui-svelte/renderer': { default: renderer },
	'svelte/internal/client': svelte_client,
	'svelte/internal/disclose-version': {},
	'svelte/internal/flags/custom-renderer': {},
	'@svarness/ui': ui,
	'@svarness/ui/view-callout.svelte': { default: Callout },
	'@svarness/ui/view-chart.svelte': { default: Chart },
	'@svarness/ui/view-tree.svelte': { default: Tree },
	'@svarness/ui/view-progress.svelte': { default: Progress },
	'@svarness/ui/view-link.svelte': { default: Link },
	'@svarness/ui/view-cut.svelte': { default: Cut },
	'@svarness/views/runtime': runtime,
};

(globalThis as Record<symbol, unknown>)[view_modules] = modules;

// Compiled views are cached under the state directory. They import nothing,
// so where they live does not matter for resolution.
export const view_cache = () => join(state_dir(), 'views');
const renderer_module = 'opentui-svelte/renderer';

const loaded = new Map<string, Promise<ViewComponent>>();

// Validates the template again (it may come from a saved session), compiles it
// for OpenTUI, writes the module under a content hash and imports it. The file
// is rewritten whenever its contents differ, so a stale or edited file in the
// cache is never imported as is.
export function load_view(template: string): Promise<ViewComponent> {
	const checked = validate_template(template);

	if (!checked.ok)
		return Promise.reject(
			new Error(invalid_view_template_text(checked.errors[0])),
		);
	let source: string;

	try {
		source = component_source(template);
	} catch (error) {
		return Promise.reject(error);
	}

	const hash = createHash('sha256')
		.update(`${VERSION}\0${renderer_module}\0${source}`)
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
	const dir = view_cache();
	const file = join(dir, `${hash}.js`);

	const code = link_view(
		compile_component(source, `view-${hash}.svelte`, {
			renderer: renderer_module,
			dev: false,
		}),
		Object.keys(modules),
	);

	await mkdir(dir, { recursive: true, mode: 0o700 });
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
