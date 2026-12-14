import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	renderer_only_app,
	touches_renderer,
} from './renderer-only.ts';

test('checks terminal and dashboard client TypeScript, not declarations or terminal primitives', () => {
	assert.equal(
		renderer_only_app('apps/terminal/src/status.ts'),
		'terminal',
	);
	assert.equal(
		renderer_only_app('apps/terminal/src/clock.svelte.ts'),
		'terminal',
	);
	assert.equal(
		renderer_only_app('apps/web/src/client/primitives/context.ts'),
		'web',
	);
	assert.equal(
		renderer_only_app('apps/web/src/server/api.ts'),
		undefined,
	);
	assert.equal(
		renderer_only_app('apps/terminal/src/app.svelte'),
		undefined,
	);
	assert.equal(
		renderer_only_app('apps/terminal/src/env.d.ts'),
		undefined,
	);
	assert.equal(
		renderer_only_app('apps/terminal/src/primitives/index.ts'),
		undefined,
	);
	assert.equal(
		renderer_only_app('packages/core/src/a.ts'),
		undefined,
	);
});

test('a terminal file importing OpenTUI or the host touches the renderer', () => {
	const touches = (source: string) =>
		touches_renderer('apps/terminal/src/a.ts', source, 'terminal');

	assert.ok(touches("import { x } from 'opentui-svelte';"));
	assert.ok(touches("import { y } from '@opentui/core';"));
	assert.ok(touches("import { readFileSync } from 'node:fs';"));
	assert.ok(touches("import { join } from 'path';"));
	assert.ok(touches("import Panel from './panel.svelte';"));
	assert.ok(touches('export const home = process.env.HOME;'));
	assert.ok(touches('export const file = Bun.file("a");'));
	assert.ok(touches("const m = await import('node:os');"));
});

test('a terminal file with logic only is reported', () => {
	const touches = (source: string) =>
		touches_renderer('apps/terminal/src/a.ts', source, 'terminal');

	assert.ok(
		!touches(
			"import { wrap } from '@svarness/presentation';\nexport const a = { process: 1 }.process;\nexport const b = 'process';",
		),
	);
	assert.ok(!touches("import { s } from './store.svelte.ts';"));
	assert.ok(!touches('export const x = window.name;'));
});

test('a browser file using the DOM, the browser or a component touches the renderer', () => {
	const touches = (source: string) =>
		touches_renderer('apps/web/src/client/a.ts', source, 'web');

	assert.ok(touches('export const w = window.innerWidth;'));
	assert.ok(touches('export const r = await fetch("/api");'));
	assert.ok(touches('export const f = (e: KeyboardEvent) => e.key;'));
	assert.ok(touches("import App from './app.svelte';"));
	assert.ok(
		!touches("import { fs } from 'node:fs';\nexport const a = 1;"),
	);
	assert.ok(
		!touches(
			"import { markdown } from '@svarness/markdown';\nexport const a = { fetch: 1 }.fetch;",
		),
	);
});
