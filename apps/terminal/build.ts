// Builds the published `svarness` package into dist/. Run with `pnpm run build`.
//
// - dist/main.js: src/main.ts and every @svarness/* workspace package, with
//   .svelte and .svelte.ts precompiled for OpenTUI. A published install has
//   no Svelte hooks registered, so nothing may be compiled from source at
//   startup.
//   The packages in external_packages stay imports and are the package's
//   dependencies.
// - dist/cli.js: the bin, a plain Node launcher (cli.js). It checks the Node
//   version and starts main.js with the flags OpenTUI needs; see cli.js.
// - dist/docs/: the user docs pages, read by the svarness_docs tool.
// - dist/eval-checks/: the shared check scripts of `svarness eval`, which a
//   case's `{checks}` names (packages/eval/checks).
// - dist/web/: the browser twin's client, its stylesheet and the view frame
//   runtime, built ahead of time; the web server reads them from here.
//
// Model-written views are still compiled at run time, with the installed
// svelte compiler, and linked against the modules main.js already loaded
// (see @svarness/views/link), so they need no files from the workspace.
import {
	build_client,
	build_dashboard,
	build_frame_runtime,
	stylesheet,
} from '@svarness/web/build';
import {
	chmod,
	copyFile,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
	compile_component,
	compile_svelte_module,
	resolve_options,
} from 'opentui-svelte/compile';
import { build, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
import { sql_assets } from './sql-assets.ts';

const here = import.meta.dirname;
const dist = join(here, 'dist');

// Keep OpenTUI's native code, the shared Svelte runtime and compiler, and
// libraries that read their own package files or WASM assets at runtime.
const external_packages = [
	'svelte',
	'@opentui/core',
	'@earendil-works/pi-ai',
	'@silvia-odwyer/photon-node',
	'@earendil-works/pi-codemode',
];

const missing = external_packages.filter(
	(name) => !(name in pkg.dependencies),
);

if (missing.length)
	throw new Error(`Not in dependencies: ${missing.join(', ')}`);

await rm(dist, { recursive: true, force: true });

// The terminal's components compile for OpenTUI's custom renderer, as
// `opentui-svelte/register` does when running from source. `.svelte.ts` rune
// modules are compiled once Vite has stripped their types.
const sql = sql_assets(join(here, '../..'));

const svelte_options = await resolve_options({
	configFile: join(here, 'svelte.config.js'),
});

const svelte_terminal: Plugin[] = [
	{
		name: 'svelte-terminal',
		enforce: 'pre',
		async transform(_code, id) {
			const path = id.split('?')[0]!;

			if (!path.endsWith('.svelte')) return;

			return {
				code: compile_component(
					await readFile(path, 'utf8'),
					path,
					svelte_options,
				),
				map: null,
			};
		},
	},
	{
		name: 'svelte-terminal-modules',
		enforce: 'post',
		transform(code, id) {
			const path = id.split('?')[0]!;

			if (!/\.svelte\.[jt]s$/.test(path)) return;

			return {
				code: compile_svelte_module(code, path, svelte_options),
				map: null,
			};
		},
	},
];

// `.sql` files imported as text (`import sql from './x.sql'`) are inlined as
// strings. Ones read at run time with
// `readFileSync(new URL('./x.sql', import.meta.url))` are rewritten and copied
// into dist/sql/ (sql-assets.ts).
const sql_as_text: Plugin = {
	name: 'sql-as-text',
	enforce: 'pre',
	async load(id) {
		const path = id.split('?')[0]!;

		if (!path.endsWith('.sql')) return;

		return `export default ${JSON.stringify(await readFile(path, 'utf8'))};`;
	},
};

const is_external = (id: string) =>
	external_packages.some(
		(name) => id === name || id.startsWith(`${name}/`),
	);

// Separate bundles keep the worker independent of the terminal runtime.
for (const entry of [
	'src/main.ts',
	'../../packages/model/src/resize-worker.ts',
]) {
	await build({
		configFile: false,
		logLevel: 'warn',
		plugins: [sql_as_text, sql.plugin, ...svelte_terminal],
		define: { SVARNESS_PREBUILT: 'true' },
		ssr: {
			noExternal: true,
			external: external_packages,
			target: 'node',
		},
		build: {
			ssr: join(here, entry),
			outDir: dist,
			emptyOutDir: false,
			minify: false,
			sourcemap: false,
			rolldownOptions: {
				external: is_external,
				output: { entryFileNames: '[name].js', codeSplitting: false },
			},
		},
	});
}

const web_dist = join(dist, 'web');

await mkdir(web_dist, { recursive: true });

await writeFile(join(web_dist, 'client.js'), await build_client());

await writeFile(
	join(web_dist, 'dashboard.js'),
	await build_dashboard(),
);

await writeFile(
	join(web_dist, 'frame.js'),
	await build_frame_runtime(),
);

await writeFile(join(web_dist, 'app.css'), await stylesheet());

// dist/cli.js: the Node launcher (cli.js).
await copyFile(join(here, 'cli.js'), join(dist, 'cli.js'));

await chmod(join(dist, 'cli.js'), 0o755);

// dist/eval-checks/: the scripts `{checks}` stands for in an eval case.
const eval_checks = join(here, '../..', 'packages/eval/checks');

await mkdir(join(dist, 'eval-checks'), { recursive: true });

for (const file of await readdir(eval_checks))
	await copyFile(
		join(eval_checks, file),
		join(dist, 'eval-checks', file),
	);

// dist/extension.d.ts: the package's types, which an extension file of
// the user's own imports. The source imports nothing and declares only
// types, so it is a declaration file as it stands.
await copyFile(
	join(here, 'src/extensions/user/api.ts'),
	join(dist, 'extension.d.ts'),
);

for (const [name, source] of sql.found) {
	await mkdir(dirname(join(dist, name)), { recursive: true });
	await copyFile(source, join(dist, name));
}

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

await writeFile(
	join(here, 'README.md'),
	(
		await readFile(join(here, '../..', 'README.md'), 'utf8')
	).replaceAll('](assets/', `](${raw_base}assets/`),
);

for (const name of ['main.js', 'cli.js'])
	console.log(
		`dist/${name} ${((await stat(join(dist, name))).size / 1024).toFixed(0)} KiB`,
	);
