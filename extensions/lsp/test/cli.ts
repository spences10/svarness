import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

function turn(cwd: string, dist: string, ...args: string[]) {
	writeFileSync(join(cwd, 'a.ts'), 'const x = 1');
	writeFileSync(join(cwd, 'requests'), '');

	const text = execFileSync(
		process.execPath,
		[
			join(dist, 'cli.js'),
			'--model',
			'deepseek/deepseek-flash',
			'--approve',
			...args,
			'--print',
			'Inspect and edit a.ts',
		],
		{
			cwd,
			timeout: 15000,
			encoding: 'utf8',
			env: {
				HOME: cwd,
				PATH: `${cwd}:${process.env.PATH}`,
				SVARNESS_DB_PATH: join(cwd, 'state.db'),
				DEEPSEEK_API_KEY: 'offline',
				NODE_OPTIONS: `--import=${import.meta.resolve('./provider.ts')}`,
			},
		},
	);

	const requests = readFileSync(join(cwd, 'requests'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));

	return { text, requests };
}

await test('shipped and standalone entries use the public tools and changed-file hook', () => {
	const install = resolve(process.argv[2]);
	const cli = join(install, 'node_modules/svarness/dist');
	const lsp = join(install, 'node_modules/@svarness/lsp');

	const manifest = JSON.parse(
		readFileSync(join(lsp, 'package.json'), 'utf8'),
	);

	const entry = join(lsp, manifest.svarness.extensions[0]);
	using tmp = mkdtempDisposableSync(join(install, 'workspace-'));
	const cwd = tmp.path;
	copyFileSync(
		join(import.meta.dirname, '../src/fake-server.ts'),
		join(cwd, 'server.ts'),
	);
	writeFileSync(
		join(cwd, 'typescript-language-server'),
		'#!/bin/sh\necho $$ >> pids\nexec node server.ts\n',
		{ mode: 0o755 },
	);

	const check = (dist: string, ...args: string[]) => {
		const { text, requests } = turn(cwd, dist, ...args);
		assert.deepEqual(requests[0].names, [
			'lsp_diagnostics',
			'lsp_hover',
			'lsp_definition',
			'lsp_references',
			'lsp_document_symbols',
		]);
		assert.equal(requests[1].last, 'a number');
		assert.match(text, /1 file · 1 with diagnostics/);
		assert.match(
			text,
			/a.ts: 1 diagnostic\(s\)\s+1:3 error \[fake\]: bad/,
		);

		const pid = Number(
			readFileSync(join(cwd, 'pids'), 'utf8')
				.trim()
				.split('\n')
				.at(-1),
		);

		assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
	};

	const without = (dist: string) => {
		const { text, requests } = turn(cwd, dist);
		assert.deepEqual(requests[0].names, []);
		assert.equal(readFileSync(join(cwd, 'a.ts'), 'utf8'), 'ERROR');
		assert.doesNotMatch(text, /Language server diagnostics/);
	};

	check(cli);
	using db = new DatabaseSync(join(cwd, 'state.db'));
	db.exec(
		"INSERT INTO settings(key, value) VALUES ('extension:lsp', 'off')",
	);
	without(cli);
	db.exec("DELETE FROM settings WHERE key = 'extension:lsp'");

	const bare = join(cwd, 'dist');
	writeFileSync(join(cwd, 'package.json'), '{"type":"module"}');
	cpSync(cli, bare, {
		recursive: true,
		filter: (path) => path !== join(cli, 'extensions/lsp'),
	});
	without(bare);
	check(bare, '-e', entry);
});
