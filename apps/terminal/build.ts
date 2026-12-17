import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shipped_packages } from '@svarness/app/extensions/package-store';
import { build_dashboard, stylesheet } from '@svarness/web/build';
import {
	cp,
	chmod,
	copyFile,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import {
	compile_component,
	compile_svelte_module,
	resolve_options,
} from 'opentui-svelte/compile';
import { build, transformWithOxc, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
import { sql_assets } from './sql-assets.ts';

const here = import.meta.dirname;
const dist = join(here, 'dist');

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

const sql = sql_assets(join(here, '../..'));

const svelte_options = await resolve_options({
	configFile: join(here, 'svelte.config.ts'),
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

for (const { root, id } of shipped_packages(
	join(here, '../../extensions'),
)) {
	const folder = join(dist, 'extensions', id);
	await mkdir(folder, { recursive: true });
	await copyFile(
		join(root, 'package.json'),
		join(folder, 'package.json'),
	);
	await cp(join(root, 'dist'), join(folder, 'dist'), {
		recursive: true,
	});
}

const web_dist = join(dist, 'web');

await mkdir(web_dist, { recursive: true });

await writeFile(
	join(web_dist, 'dashboard.js'),
	await build_dashboard(),
);

await writeFile(join(web_dist, 'app.css'), await stylesheet());

async function emit_script(source: string, out: string) {
	const { code } = await transformWithOxc(
		await readFile(source, 'utf8'),
		source,
	);

	await writeFile(join(out, basename(source, '.ts') + '.js'), code);
}

await emit_script(join(here, 'cli.ts'), dist);

await chmod(join(dist, 'cli.js'), 0o755);

const eval_checks = join(here, '../..', 'packages/eval/checks');
const checks_dist = join(dist, 'eval-checks');

await mkdir(checks_dist, { recursive: true });

for (const file of await readdir(eval_checks))
	await emit_script(join(eval_checks, file), checks_dist);

execFileSync(
	process.execPath,
	[
		fileURLToPath(import.meta.resolve('typescript/bin/tsc')),
		'--ignoreConfig',
		'--declaration',
		'--emitDeclarationOnly',
		'--rewriteRelativeImportExtensions',
		'--skipLibCheck',
		'--target',
		'esnext',
		'--module',
		'nodenext',
		'--outDir',
		dist,
		join(here, '../../packages/domain/src/extension-api.ts'),
	],
	{ stdio: 'inherit' },
);

await writeFile(
	join(dist, 'extension.d.ts'),
	"export type * from './extension-api.js';\n",
);

for (const [name, source] of sql.found) {
	await mkdir(dirname(join(dist, name)), { recursive: true });
	await copyFile(source, join(dist, name));
}

const unbundled_pages = [
	'releases.md',
	'extensions.md',
	'extension-examples.md',
];

const docs = join(dist, 'docs');

await mkdir(docs, { recursive: true });

for (const file of await readdir(join(here, '../..', 'docs')))
	if (file.endsWith('.md') && !unbundled_pages.includes(file))
		await copyFile(
			join(here, '../..', 'docs', file),
			join(docs, file),
		);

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
