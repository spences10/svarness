import * as ui from '@svarness/ui';
import Callout from '@svarness/ui/view-callout.svelte';
import Chart from '@svarness/ui/view-chart.svelte';
import Cut from '@svarness/ui/view-cut.svelte';
import Link from '@svarness/ui/view-link.svelte';
import Progress from '@svarness/ui/view-progress.svelte';
import Tree from '@svarness/ui/view-tree.svelte';
import { view_cut_text } from '@svarness/view';
import {
	component_source,
	max_render_items,
	type ViewData,
} from '@svarness/views';
import { link_view, view_modules } from '@svarness/views/link';
import * as runtime from '@svarness/views/runtime';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vite-plus/test';
import { render } from 'svelte/server';
// @ts-expect-error Svelte ships no types for its internal server module.
import * as svelte_server from 'svelte/internal/server';
import { compile } from 'svelte/compiler';
import type { Component } from 'svelte';
import Frame from './frame/frame.svelte';

const modules = {
	'svelte/internal/server': svelte_server,
	'svelte/internal/disclose-version': {},
	'svelte/internal/flags/async': {},
	'@svarness/ui': ui,
	'@svarness/ui/view-callout.svelte': { default: Callout },
	'@svarness/ui/view-chart.svelte': { default: Chart },
	'@svarness/ui/view-tree.svelte': { default: Tree },
	'@svarness/ui/view-progress.svelte': { default: Progress },
	'@svarness/ui/view-link.svelte': { default: Link },
	'@svarness/ui/view-cut.svelte': { default: Cut },
	'@svarness/views/runtime': runtime,
};

// The page's view, compiled for the server so a test can read what it draws,
// and drawn by the same frame component the browser mounts.
async function html(template: string, data: ViewData) {
	Reflect.set(globalThis, view_modules, modules);

	const code = link_view(
		compile(component_source(template), {
			filename: 'view.svelte',
			generate: 'server',
		}).js.code,
		Object.keys(modules),
	);

	const dir = await mkdtemp(join(tmpdir(), 'view-cut-'));

	try {
		const file = join(dir, 'view.js');
		await writeFile(file, code);

		// SAFETY: a compiled view's default export is its component.
		const view = (await import(pathToFileURL(file).href)) as {
			default: Component<{ data: unknown }>;
		};

		return render(Frame, {
			props: { view_component: view.default, data },
		}).body.replace(/<!--[\s\S]*?-->/g, '');
	} finally {
		await rm(dir, { recursive: true });
	}
}

const nested =
	'<Box>{#each data.groups as g}{#each g as x}<Text>{x}</Text>{/each}{/each}</Box>';

const groups = (outer: number, inner: number) => ({
	groups: Array.from({ length: outer }, (_, g) =>
		Array.from({ length: inner }, (_, i) => `g${g}-row-${i}`),
	),
});

test('the browser twin draws a view under the budget whole, with no note', async () => {
	const out = await html(nested, groups(2, 20));
	expect(out).toContain('g1-row-19');
	expect(out).not.toContain('View cut');
});

test('the browser twin cuts nested lists past the budget and says so', async () => {
	expect(30 * 100).toBeGreaterThan(max_render_items);
	const out = await html(nested, groups(30, 100));
	expect(out).toContain('g18-row-99');
	expect(out).not.toContain('g20-row-0');
	expect(out).toContain(view_cut_text);
});
