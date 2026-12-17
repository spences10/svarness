import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { parse } from 'yaml';
import { check_installed_host } from './extension-ci.ts';
import { mixed_changes } from './files.ts';

function sandbox_files() {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'extension-ci-'));

	function put(path: string, contents: string) {
		const file = join(dir.path, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, contents);
	}

	return { ...dir, put, [Symbol.dispose]: () => dir.remove() };
}

test('mixed changes request review only across the independent package boundary', () => {
	const host = 'apps/terminal/src/extensions/user/index.ts';
	const local = '.svarness/extensions/architecture/index.ts';
	const feature = 'extensions/feature/index.ts';
	expect(mixed_changes([host, local])).toBe(false);
	expect(mixed_changes([feature, local])).toBe(false);
	expect(mixed_changes([host, feature])).toBe(true);
});

test('the installed CLI cannot pull in an extension through its dependency tree', () => {
	using root = sandbox_files();
	root.put(
		'package.json',
		JSON.stringify({ name: 'app', dependencies: { extra: '1.0.0' } }),
	);
	root.put(
		'node_modules/extra/package.json',
		JSON.stringify({
			name: 'extra',
			version: '1.0.0',
			svarness: { extensions: ['./index.js'] },
		}),
	);
	expect(() => check_installed_host(root.path)).toThrow(
		'includes an extension: extra',
	);
});

test('the isolated checkout handles zero packages and runs all three scripts against the tarball', () => {
	using root = sandbox_files();
	const repo = join(import.meta.dirname, '../..');

	const workflow = parse(
		readFileSync(join(repo, '.github/workflows/ci.yml'), 'utf8'),
	);

	const patterns: string =
		workflow.jobs.extensions.steps[0].with['sparse-checkout'];

	for (const path of patterns.trim().split('\n')) {
		if (path.endsWith('/')) continue;
		const target = join(root.path, path);
		mkdirSync(dirname(target), { recursive: true });
		copyFileSync(join(repo, path), target);
	}

	root.put(
		'package/package.json',
		JSON.stringify({
			name: 'svarness',
			version: '0.0.0',
			types: './extension.d.ts',
		}),
	);
	root.put('package/extension.d.ts', 'export type Public = string;');

	const options = {
		cwd: root.path,
		encoding: 'utf8',
		env: { ...process.env, npm_config_offline: 'true' },
	} as const;

	execFileSync('tar', ['czf', 'cli.tgz', 'package'], options);

	const run = () =>
		execFileSync(
			process.execPath,
			['tools/checks/extension-ci.ts', 'extensions', '.'],
			options,
		);

	expect(run()).toContain('No independent extensions');
	root.put(
		'extensions/one/package.json',
		JSON.stringify({
			name: 'one',
			version: '1.0.0',
			scripts: {
				'check:api': 'node verify.cjs',
				build: 'node verify.cjs',
				test: 'node verify.cjs',
			},
		}),
	);
	root.put(
		'extensions/one/verify.cjs',
		`
		const fs = require('node:fs');
		if (!fs.existsSync('node_modules/svarness/extension.d.ts') || fs.existsSync('../../tools')) process.exit(1);
		console.log('ran:' + process.env.npm_lifecycle_event);
	`,
	);
	expect(run().match(/ran:[\w:]+/g)).toEqual([
		'ran:check:api',
		'ran:build',
		'ran:test',
	]);
}, 20_000);
