import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exposed_paths } from './discovery.ts';
import { api, render_tool_sample, search_tools } from './index.ts';

const echo = {
	name: 'demo_box__echo',
	group: 'demo',
	description: 'Echo the word.',
	inputSchema: {
		type: 'object',
		properties: { word: { type: 'string' } },
	},
	outputSchema: { type: 'string' },
};

const status = {
	name: 'git__status',
	group: 'git',
	description: 'Show the working tree status.',
	inputSchema: {
		type: 'object',
		properties: {
			path: { type: 'string' },
			short: { type: 'boolean', description: 'One line per file.' },
		},
		required: ['path'],
	},
	outputSchema: {
		type: 'object',
		properties: {
			branch: { type: 'string' },
			changes: { type: 'array', items: { $ref: '#/$defs/Change' } },
			mode: { enum: ['fast', 'full'] },
		},
		required: ['branch'],
		$defs: {
			Change: {
				type: 'object',
				properties: {
					path: { type: 'string' },
					kind: { type: 'string' },
				},
				required: ['path', 'kind'],
			},
		},
	},
};

const diff = {
	name: 'git__diff',
	group: 'git',
	description: 'Show changes between commits and the working tree.',
	inputSchema: {
		type: 'object',
		properties: { staged: { type: 'boolean' } },
	},
};

const log = {
	name: 'git__log',
	group: 'git',
	description: 'List recent commits.',
};

const read = {
	name: 'read',
	group: 'files',
	description: 'Read a file from the workspace.',
	outputSchema: { type: 'string' },
};

const tools = [echo, status, diff, log, read];

void test('a tool sample is its description and its signature', () => {
	const sample = render_tool_sample(echo);

	assert.ok(sample.includes('Echo the word.'));
	assert.ok(sample.includes('word?: string'));
	assert.ok(sample.includes('Promise<string>'));
});

void test('required fields lose the question mark and property descriptions become comments', () => {
	const sample = render_tool_sample(status);

	assert.ok(sample.includes('path: string'));
	assert.ok(sample.includes('// One line per file.'));
	assert.ok(sample.includes('short?: boolean;'));
});

void test('output types carry enums, arrays and local references', () => {
	const sample = render_tool_sample(status);

	assert.ok(sample.includes('mode?: "fast" | "full"'));
	assert.ok(
		sample.includes('changes?: { kind: string; path: string }[]'),
	);
	assert.ok(sample.includes('branch: string'));
});

void test('a recursive reference renders as unknown', () => {
	const sample = render_tool_sample({
		name: 'walk',
		inputSchema: {
			$defs: {
				Node: {
					type: 'object',
					properties: { next: { $ref: '#/$defs/Node' } },
				},
			},
			$ref: '#/$defs/Node',
		},
	});

	assert.ok(sample.includes('next?: unknown'));
});

void test('unions and integer constraints reach the type', () => {
	const sample = render_tool_sample({
		name: 'count',
		inputSchema: {
			type: 'object',
			properties: {
				total: { type: 'integer', minimum: 0 },
				label: { anyOf: [{ type: 'string' }, { type: 'null' }] },
			},
		},
	});

	assert.ok(sample.includes('// @integer'));
	assert.ok(sample.includes('// @minimum 0'));
	assert.ok(sample.includes('label?: string | null'));
});

void test('a tool without schemas renders unknown arguments and result', () => {
	assert.equal(
		render_tool_sample({ name: 'plain' }),
		'plain(args: unknown): Promise<unknown>',
	);
});

void test('search ranks a name match above a description match', () => {
	const names = search_tools(tools, 'git').map((tool) => tool.name);

	assert.deepEqual(names, ['git__log', 'git__diff', 'git__status']);
});

void test('search finds tools by group and by description', () => {
	assert.deepEqual(
		search_tools(tools, 'files').map((tool) => tool.name),
		['read'],
	);
	// Both describe the working tree, so neither outranks the other.
	assert.deepEqual(
		search_tools(tools, 'working tree')
			.map((tool) => tool.name)
			.sort(),
		['git__diff', 'git__status'],
	);
});

void test('search honours a limit and lists every tool for an empty query', () => {
	assert.equal(search_tools(tools, '', 2).length, 2);
	assert.equal(search_tools(tools, 'git', 1).length, 1);
	assert.deepEqual(
		search_tools(tools, '').map((tool) => tool.name),
		tools.map((tool) => tool.name),
	);
});

void test('search returns nothing for words no tool has', () => {
	assert.deepEqual(search_tools(tools, 'quantum'), []);
});

void test('the catalog lists every tool with its signature', () => {
	const catalog = api(tools);

	assert.ok(catalog.startsWith('5 tools'));
	assert.ok(
		catalog.includes(
			'[git] git__diff(args: { staged?: boolean }): Promise<unknown>',
		),
	);
	assert.ok(catalog.includes('— Read a file from the workspace.'));
});

void test('a query shows only ranked matches', () => {
	const found = api(tools, 'log');

	assert.ok(found.startsWith("'log': 1 tool"));
	assert.ok(found.includes('git__log'));
	assert.ok(!found.includes('git__diff'));
});

void test('several queries answer in one call without repeating a tool', () => {
	const found = api(tools, 'read', '@git', 1);

	assert.ok(found.includes("'read'"));
	assert.ok(found.includes('group git: 3 tools'));
	assert.equal(found.match(/git__status/g)?.length, 1);
	assert.ok(found.includes("api({group: 'git'}, 3) shows more."));
});

void test('an object query searches or filters by group and namespace', () => {
	assert.ok(api(tools, { query: 'log' }).includes("'log': 1 tool"));
	assert.ok(
		api(tools, { group: 'files' }).includes('group files: 1 tool'),
	);
	assert.ok(
		api(tools, { namespace: 'git' }).includes('group git: 3 tools'),
	);
	assert.equal(
		api(tools, { group: 'git', limit: 2 }).match(/git__/g)?.length,
		2,
	);
});

void test('a count above the default page size is honoured', () => {
	const many = Array.from({ length: 150 }, (_, at) => ({
		name: `tool_${at}`,
		description: 'A generated tool.',
	}));

	const listed = (text: string) =>
		text.split('\n').filter((line) => line.startsWith('tool_'))
			.length;

	assert.equal(listed(api(many)), 10);

	const page = api(many, 'tool', 120);

	assert.ok(page.includes("'tool': 150 tools"));
	assert.equal(listed(page), 120);
	assert.ok(page.includes("api('tool', 150) shows more."));
});

void test('a namespace prefix lists its tools', () => {
	const found = api(tools, 'git__*');

	assert.ok(found.startsWith('git__*: 3 tools'));
	assert.ok(!found.includes('read'));
});

void test('an unmatched query says how to find a tool', () => {
	const found = api(tools, 'quantum');

	assert.ok(found.includes('no tool matches'));
	assert.ok(found.includes('ALL_TOOLS'));
});

void test('a tool with a script_path is found by its alias and shown beside its flat name', () => {
	const aliased = [
		{
			name: 'workspace_list',
			group: 'files',
			description: 'List the files in a directory.',
			script_path: 'workspace.list',
		},
		{
			name: 'workspace_read',
			group: 'files',
			description: 'Read a file.',
			script_path: 'workspace.read',
		},
		{ name: 'read', group: 'files', description: 'Read a file.' },
	];

	assert.deepEqual(
		search_tools(aliased, 'workspace.list').map(
			(found) => found.name,
		),
		['workspace_list'],
	);

	const catalog = api(aliased);

	assert.ok(catalog.includes('tools.workspace.list'));
	assert.ok(catalog.includes('workspace_list('));

	assert.ok(api(aliased, '@workspace').includes('workspace_read'));
	assert.ok(api(aliased, 'workspace*').includes('workspace_list'));
});

void test('a path another tool, a prefix or a registered name claims stays unexposed', () => {
	const paths = exposed_paths([
		{ name: 'a_list', script_path: 'a.list' },
		{ name: 'a_read', script_path: 'a.read' },
		{ name: 'taken_list', script_path: 'taken.list' },
		{ name: 'taken' },
		{ name: 'b_list', script_path: 'b.list' },
		{ name: 'c_list', script_path: 'b.list' },
		{ name: 'd_list', script_path: 'code.list' },
		{ name: 'code', script_path: 'code.list' },
	]);

	assert.equal(paths.get('a_list'), 'a.list');
	assert.equal(paths.get('a_read'), 'a.read');
	assert.equal(paths.get('taken_list'), undefined);
	assert.equal(paths.get('b_list'), undefined);
	assert.equal(paths.get('c_list'), undefined);
	assert.equal(paths.get('d_list'), undefined);
});

void test('discovery never shows a path the sandbox leaves unexposed', () => {
	const clashing = [
		{
			name: 'a_list',
			description: 'List files.',
			script_path: 'a.list',
		},
		{
			name: 'a_group',
			description: 'Group files.',
			script_path: 'a.list',
		},
		{
			name: 'b_list',
			description: 'List more files.',
			script_path: 'b.list',
		},
		{
			name: 'b_list_deep',
			description: 'List them deeper.',
			script_path: 'b.list.deep',
		},
	];

	const catalog = api(clashing);

	assert.ok(catalog.includes('a_list('));
	assert.ok(!catalog.includes('tools.a.list'));
	assert.ok(!catalog.includes('tools.b.list'));

	const found = search_tools(clashing, 'a.list');

	assert.equal(found[0]?.script_path, undefined);
});

void test('an empty tool list says so', () => {
	assert.equal(api([]), 'No tools are available in this script.');
});
