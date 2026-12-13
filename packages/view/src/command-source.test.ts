import { expect, test } from 'vite-plus/test';
import { source_output, source_rows } from './command-source.ts';

const ran = (command: string, output = 'const a = 1;\n') => ({
	command,
	status: 'done' as const,
	exit_code: 0,
	output,
});

const language = (command: string, output?: string) =>
	source_output(ran(command, output))?.language;

test('a command that prints one file is read by the file extension', () => {
	expect(language('cat src/foo.ts')).toBe('typescript');
	expect(language('cat -n src/foo.ts')).toBe('typescript');
	expect(language('sed -n 1,40p a/b.svelte')).toBe('svelte');
	expect(language("sed -n '10,$p' a.py")).toBeUndefined();
	expect(language("sed -n '10,20p' a.py")).toBe('python');
	expect(language('head -n 20 "src/my file.js"')).toBe('javascript');
	expect(language('head -20 a.rs')).toBe('rust');
	expect(language('tail -n20 a.json')).toBe('json');
	expect(language('tail -n 5 a.yml')).toBe('yaml');
});

test('anything that is not clearly one file stays plain', () => {
	for (const command of [
		'cat a.ts b.ts',
		'cat *.ts',
		'cat a.ts | head',
		'cat a.ts > b.ts',
		'cat $FILE.ts',
		'cd x && cat a.ts',
		'cat -A a.ts',
		'cat',
		'cat Makefile',
		'cat a.unknown',
		'head -c 20 a.ts',
		'tail -f a.ts',
		'tail -n x a.ts',
		'sed -n p a.ts',
		'sed s/a/b/ a.ts',
		'sed -i 1p a.ts',
		'sed -n 1,5p',
		'grep -n foo a.ts',
		'bun test a.ts',
		'git show HEAD:a.ts',
		"cat 'a.ts",
	])
		expect(language(command), command).toBeUndefined();
});

test.each([
	['codemode', '{"files":2}'],
	[
		'mcp__mcp_sqlite_tools__execute_read_query',
		'{\n  "rows": [{"count": 2}]\n}',
	],
	['mcp__mcp_omnisearch__search', '[{"name":"exa_search"}]'],
])(
	'%s highlights JSON but leaves mixed output and errors plain',
	(tool, output) => {
		const run = { ...ran(tool, output), tool };
		expect(source_output(run)?.language).toBe('json');
		expect(
			source_output({ ...run, output: 'log\n[1]' }),
		).toBeUndefined();
		expect(
			source_output({ ...run, output: output.slice(0, -1) }),
		).toBeUndefined();
		expect(source_output({ ...run, exit_code: 1 })).toBeUndefined();
	},
);

test('a failed, running, tool or cut output stays plain', () => {
	const base = ran('cat a.ts');

	expect(source_output({ ...base, exit_code: 1 })).toBeUndefined();
	expect(
		source_output({ ...base, status: 'running' }),
	).toBeUndefined();
	expect(source_output({ ...base, tool: 'cat' })).toBeUndefined();
	expect(source_output({ ...base, output: '' })).toBeUndefined();
	expect(source_output({ ...base, output: 'a\0b' })).toBeUndefined();

	expect(
		source_output({ ...base, output: 'x'.repeat(20_000) }),
	).toBeUndefined();
});

test('a line-number gutter is kept apart, and a half-numbered output stays plain', () => {
	const numbered = source_output(
		ran('cat -n a.ts', '     1\tconst a = 1;\n     2\t\n'),
	);

	expect(numbered).toEqual({
		language: 'typescript',
		numbered: true,
	});

	expect(
		source_output(ran('cat a.ts', '     1\tconst a = 1;\nlet b;\n')),
	).toBeUndefined();

	expect(source_output(ran('cat a.ts'))?.numbered).toBe(false);
});

test('rows keep the gutter out of the highlighted code', () => {
	const rows = source_rows('     1\tconst a = 1;\n     2\t// c\n', {
		language: 'typescript',
		numbered: true,
	});

	expect(rows).toHaveLength(2);
	expect(rows[0].gutter).toBe('     1  ');
	expect(rows[0].segments.map((s) => s.text).join('')).toBe(
		'const a = 1;',
	);
	expect(rows[0].segments.some((s) => s.token === 'keyword')).toBe(
		true,
	);
});

test('rows colour a block comment across lines', () => {
	const rows = source_rows('/* a\n b */\nlet x;\n', {
		language: 'typescript',
		numbered: false,
	});

	expect(rows).toHaveLength(3);
	expect(rows[1].segments.every((s) => s.token === 'comment')).toBe(
		true,
	);
	expect(rows[0].gutter).toBe('');
});
