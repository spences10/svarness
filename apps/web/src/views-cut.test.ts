import * as library from '@svarness/ui/view-components';
import { view_cut_text } from '@svarness/view';
import { component_source, type ViewData } from '@svarness/views';
import { link_view, view_modules } from '@svarness/views/link';
import { view_library } from '@svarness/views/runtime';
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
	[view_library]: library,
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

test('the browser frame resolves the public view components', async () => {
	const out = await html(
		`<Box>
		<Text><Span>inline</Span><Link href="https://example.com">site</Link></Text>
		<Callout text="notice" /><Chart rows={[{label: 'fruit', value: 1}]} />
		<Tree paths={['a.ts']} /><Progress value={1} max={2} label="done" />
	</Box>`,
		null,
	);

	for (const text of [
		'inline',
		'https://example.com',
		'notice',
		'fruit',
		'a.ts',
		'done',
	])
		expect(out).toContain(text);
});

test('the browser twin draws a view under the budget whole, with no note', async () => {
	const out = await html(nested, groups(2, 20));
	expect(out).toContain('g1-row-19');
	expect(out).not.toContain('View cut');
});

test('the browser twin cuts nested lists past the budget and says so', async () => {
	const out = await html(nested, groups(30, 100));
	expect(out).toContain('g29-row-64');
	expect(out).not.toContain('g0-row-65');
	expect(out).toContain(view_cut_text);
});
