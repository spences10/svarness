import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	declaration_findings,
	top_level_names,
	type Declared,
} from './declarations.ts';
import { parse_source } from './source.ts';

const names = (file: string, source: string) =>
	top_level_names(parse_source(file, source)).map(
		({ name, exported }) => (exported ? `export ${name}` : name),
	);

test('reads every kind of top-level declaration, exported or not', () => {
	assert.deepEqual(
		names(
			'packages/core/src/a.ts',
			[
				'export function inside() {}',
				'const within = () => true;',
				'export type TwinWay = string;',
				'interface Json {}',
				'export class Settings {}',
				'export const a = 1, b = 2;',
				'const { skipped } = object;',
				'enum Phase { idle }',
				'function outer() { const inner = 1; }',
			].join('\n'),
		),
		[
			'export inside',
			'within',
			'export TwinWay',
			'Json',
			'export Settings',
			'export a',
			'export b',
			'Phase',
			'outer',
		],
	);
});

test('re-exports, declaration files and SvelteKit routes declare nothing', () => {
	assert.deepEqual(
		names(
			'packages/core/src/index.ts',
			"export { inside } from './paths';\nexport * from './more';",
		),
		[],
	);
	assert.deepEqual(names('apps/web/src/x.d.ts', 'type A = 1;'), []);
	assert.deepEqual(
		names(
			'apps/site/src/routes/+page.server.ts',
			'export const load = () => {};',
		),
		[],
	);
});

test('a component declares only what its module script does', () => {
	assert.deepEqual(
		names(
			'apps/web/src/client/a.svelte',
			'<script module lang="ts">export const shared = 1;</script>\n<script lang="ts">const local = 2;</script>\n<p>{local}</p>',
		),
		['export shared'],
	);
});

const at = (
	name: string,
	file: string,
	owner: string,
	exported = false,
): Declared & { file: string; owner: string } => ({
	name,
	file,
	owner,
	exported,
	line: 1,
});

const keys = (found: ReturnType<typeof declaration_findings>) =>
	found.map((item) => `${item.key} @ ${item.file}`);

test('one name in two packages is a finding in each', () => {
	assert.deepEqual(
		keys(
			declaration_findings(
				[
					at('within', 'tools/checks/boundaries.ts', 'root'),
					at(
						'within',
						'packages/local/src/git.ts',
						'@svarness/local',
					),
					at(
						'within',
						'packages/local/src/other.ts',
						'@svarness/local',
					),
				],
				new Map(),
			),
		),
		[
			'within @ tools/checks/boundaries.ts',
			'within @ packages/local/src/git.ts',
		],
	);
});

test('an exported name in two files of one package is a finding', () => {
	assert.deepEqual(
		keys(
			declaration_findings(
				[
					at(
						'TwinWay',
						'apps/terminal/src/commands/commands.ts',
						'svarness',
						true,
					),
					at(
						'TwinWay',
						'apps/terminal/src/commands/parity.ts',
						'svarness',
						true,
					),
				],
				new Map(),
			),
		),
		[
			'TwinWay @ apps/terminal/src/commands/commands.ts',
			'TwinWay @ apps/terminal/src/commands/parity.ts',
		],
	);
});

test('private helpers sharing a name inside one package pass', () => {
	assert.deepEqual(
		declaration_findings(
			[
				at('line', 'packages/core/src/a.ts', '@svarness/core'),
				at('line', 'packages/core/src/b.ts', '@svarness/core', true),
			],
			new Map(),
		),
		[],
	);
});

test('an exempt name passes in its listed files, not in a new one', () => {
	const exempt = new Map([
		[
			'Validation',
			new Set(['packages/a/src/v.ts', 'packages/b/src/v.ts']),
		],
	]);

	const listed = [
		at('Validation', 'packages/a/src/v.ts', 'a', true),
		at('Validation', 'packages/b/src/v.ts', 'b', true),
	];

	assert.deepEqual(declaration_findings(listed, exempt), []);
	assert.deepEqual(
		keys(
			declaration_findings(
				[
					...listed,
					at('Validation', 'packages/c/src/v.ts', 'c', true),
				],
				exempt,
			),
		),
		[
			'Validation @ packages/a/src/v.ts',
			'Validation @ packages/b/src/v.ts',
			'Validation @ packages/c/src/v.ts',
		],
	);
});

test('eval case fixtures declare nothing', () => {
	assert.deepEqual(
		names(
			'packages/eval/cases/tuning/chat-only-explain/fixture/packages/parser/index.ts',
			'export function parse() {}',
		),
		[],
	);
	assert.deepEqual(
		names('packages/eval/checks/a.js', 'const a = 1;'),
		['a'],
	);
});
