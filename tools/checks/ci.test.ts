import { expect, test } from 'vite-plus/test';
import { ci_plan } from './ci.ts';

const packages = ['extensions/agents', 'extensions/lsp'];

const full = {
	tasks: ['checks', '1/2', '2/2', 'browser'],
	pack: true,
	extensions: packages,
};

test('only standalone Markdown gets the formatting shortcut', () => {
	const docs = ['.agents/skills/ci/SKILL.md', 'security/pilot.md'];

	expect(ci_plan(docs, packages, true)).toEqual({
		tasks: ['format'],
		pack: false,
		extensions: [],
	});
	expect(
		ci_plan([...docs, 'docs/commands.md'], packages, false),
	).toEqual(full);
});

test('extension edits and their changeset need one packed CLI and one package check', () => {
	const files = [
		'extensions/lsp/src/client.ts',
		'extensions/lsp/test/cli.ts',
		'.changeset/lsp.md',
	];

	expect(ci_plan(files, packages, false)).toEqual({
		tasks: ['checks'],
		pack: true,
		extensions: ['extensions/lsp'],
	});
	expect(ci_plan(files, packages, true)).toEqual(full);
});

test('site edits do not need the CLI, but extension preview metadata needs both', () => {
	expect(
		ci_plan(['apps/site/src/app.html'], packages, false),
	).toEqual({
		tasks: ['checks', 'site'],
		pack: false,
		extensions: [],
	});
	expect(
		ci_plan(
			[
				'extensions/README.md',
				'extensions/agents/package.json',
				'extensions/lsp/src/client.ts',
			],
			packages,
			false,
		),
	).toEqual({
		tasks: ['checks', 'site'],
		pack: true,
		extensions: packages,
	});
});

test('dashboard changes reach the terminal, browser and packaged CLI consumers', () => {
	expect(ci_plan(['apps/web/src/build.ts'], packages, false)).toEqual(
		{
			...full,
			tasks: ['checks', 'apps', 'browser'],
		},
	);
});

test.each([
	{ files: [] },
	{ files: ['pnpm-lock.yaml', 'extensions/lsp/src/client.ts'] },
	{ files: ['packages/domain/src/harness-api/index.ts'] },
	{
		files: ['apps/terminal/src/main.ts', '.github/workflows/ci.yml'],
	},
	{ files: ['extensions/removed/src/index.ts'] },
	{ files: ['security/README.md'] },
])('unknown or shared impact runs full CI: $files', ({ files }) => {
	expect(ci_plan(files, packages, false)).toEqual(full);
});
