// Builds the published `svarness` package into dist/. Run with `bun run build`.
//
// - dist/main.js: src/main.ts and every @svarness/* workspace package, with
//   .svelte and .svelte.ts precompiled for OpenTUI. A published install has
//   no bunfig preload, so nothing may be compiled from source at startup.
//   The packages in external_packages stay imports and are the package's
//   dependencies.
// - dist/cli.js: the bin. It registers opentui-svelte's Bun plugin before
//   loading main.js, so the external `svelte` resolves to the runtime that
//   drives a custom renderer (what the bunfig preload does from source).
// - dist/docs/: the user docs pages, read by the svarness_docs tool.
// - dist/guardrails.default.json: the default guardrails policy.
// - dist/web/: the browser twin's client, its stylesheet and the view frame
//   runtime, built ahead of time; the web server reads them from here.
//
// Model-written views are still compiled at run time, with the installed
// svelte compiler, and linked against the modules main.js already loaded
// (see @svarness/views/link), so they need no files from the workspace.
import {
	build_client,
	build_frame_runtime,
	stylesheet,
} from '@svarness/web/build';
import {
	copyFile,
	mkdir,
	readdir,
	rm,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { createSveltePlugin } from 'opentui-svelte/bun-plugin';
import pkg from './package.json' with { type: 'json' };

const here = import.meta.dirname;
const dist = join(here, 'dist');

// Native code (OpenTUI), Svelte (the compiler is needed at run time and views
// must share the app's runtime instance) and the pi packages, which read
// their own package files at run time.
const external_packages = [
	'svelte',
	'opentui-svelte',
	'@opentui/core',
	'@earendil-works/pi-ai',
	'@earendil-works/pi-coding-agent',
	'@earendil-works/pi-codemode',
];

const missing = external_packages.filter(
	(name) =>
		!(name in pkg.dependencies) &&
		!(
			name === '@opentui/core' && 'opentui-svelte' in pkg.dependencies
		),
);

if (missing.length)
	throw new Error(`Not in dependencies: ${missing.join(', ')}`);

await rm(dist, { recursive: true, force: true });

const result = await Bun.build({
	entrypoints: [join(here, 'src/main.ts')],
	outdir: dist,
	target: 'bun',
	format: 'esm',
	external: external_packages.flatMap((name) => [name, `${name}/*`]),
	plugins: [
		createSveltePlugin({
			configFile: join(here, 'svelte.config.js'),
		}),
	],
	define: { SVARNESS_PREBUILT: 'true' },
});

if (!result.success) {
	for (const log of result.logs) console.error(log);
	throw new Error('Build failed.');
}

const web = join(dist, 'web');

await mkdir(web, { recursive: true });

await writeFile(join(web, 'client.js'), await build_client());

await writeFile(join(web, 'frame.js'), await build_frame_runtime());

await writeFile(join(web, 'app.css'), await stylesheet());

await writeFile(
	join(dist, 'cli.js'),
	`#!/usr/bin/env bun
// The svarness bin. Svelte's default entry points are its server build; this
// plugin points them at the client build that drives OpenTUI before the app
// loads (the bunfig preload does the same when running from source).
import { plugin } from 'bun';
import { createSveltePlugin } from 'opentui-svelte/bun-plugin';

plugin(createSveltePlugin({ configFile: false }));
await import('./main.js');
`,
	{ mode: 0o755 },
);

// dist/guardrails.default.json: the shipped guardrails policy, read at
// startup from next to main.js (packages/local/src/policy.ts).
await copyFile(
	join(here, '../../packages/local/src/guardrails.default.json'),
	join(dist, 'guardrails.default.json'),
);

// dist/docs/: the user docs the model reads with its svarness_docs tool. The
// tool resolves them next to main.js. These pages are for contributors.
const contributor_pages = ['releases.md', 'extensions.md'];
const docs = join(dist, 'docs');

await mkdir(docs, { recursive: true });

for (const file of await readdir(join(here, '../..', 'docs')))
	if (file.endsWith('.md') && !contributor_pages.includes(file))
		await copyFile(
			join(here, '../..', 'docs', file),
			join(docs, file),
		);

// npm packs README and LICENSE only from the package's own folder. The
// package has no assets/, so the npm README points its images at GitHub.
const raw_base =
	'https://raw.githubusercontent.com/spences10/svarness/main/';

await copyFile(join(here, '../..', 'LICENSE'), join(here, 'LICENSE'));

await Bun.write(
	join(here, 'README.md'),
	(
		await Bun.file(join(here, '../..', 'README.md')).text()
	).replaceAll('](assets/', `](${raw_base}assets/`),
);

for (const output of result.outputs)
	console.log(
		`${output.path.slice(here.length + 1)} ${(output.size / 1024).toFixed(0)} KiB`,
	);
