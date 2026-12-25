import assert from 'node:assert/strict';
import { test } from 'node:test';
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
		'tools.extensions.plain(args: unknown): Promise<unknown>',
	);
});

void test('search ranks a name match above a description match', () => {
	const names = search_tools(tools, 'git').map((tool) => tool.name);

	assert.deepEqual(names, [
		'extensions.git__log',
		'extensions.git__diff',
		'extensions.git__status',
	]);
});

void test('search finds tools by group and by description', () => {
	assert.deepEqual(
		search_tools(tools, 'files').map((tool) => tool.name),
		['extensions.read'],
	);
	// Both describe the working tree, so neither outranks the other.
	assert.deepEqual(
		search_tools(tools, 'working tree')
			.map((tool) => tool.name)
			.sort(),
		['extensions.git__diff', 'extensions.git__status'],
	);
});

void test('search honours a limit and lists every tool for an empty query', () => {
	assert.equal(search_tools(tools, '', 2).length, 2);
	assert.equal(search_tools(tools, 'git', 1).length, 1);
	assert.deepEqual(
		search_tools(tools, '').map((tool) => tool.name),
		tools.map((tool) => 'extensions.' + tool.name),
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
			'[git] tools.extensions.git__diff(args: { staged?: boolean }): Promise<unknown>',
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
		text
			.split('\n')
			.filter((line) => line.startsWith('tools.extensions.tool_'))
			.length;

	assert.equal(listed(api(many)), 10);

	const page = api(many, 'tool', 120);

	assert.ok(page.includes("'tool': 150 tools"));
	assert.equal(listed(page), 120);
	assert.ok(page.includes("api('tool', 150) shows more."));
});

void test('a namespace prefix lists its tools', () => {
	const found = api(tools, 'extensions.git__*');

	assert.ok(found.startsWith('extensions.git__*: 3 tools'));
	assert.ok(!found.includes('read'));
});

void test('an unmatched query says how to find a tool', () => {
	const found = api(tools, 'quantum');

	assert.ok(found.includes('no tool matches'));
	assert.ok(found.includes('ALL_TOOLS'));
});

void test('catalogue, namespace and prefix queries show only callable paths', () => {
	const registered = [
		{ name: 'list', script_path: 'workspace.list' },
		{ name: 'read', script_path: 'workspace.read' },
	];

	assert.deepEqual(
		search_tools(registered, 'workspace.list').map((t) => t.name),
		['workspace.list'],
	);
	assert.ok(
		api(registered, '@workspace').includes('tools.workspace.read('),
	);
	assert.ok(
		api(registered, 'workspace*').includes('tools.workspace.list('),
	);
	assert.ok(!api(registered).includes('tools.list('));
});

void test('ambiguous, prefix and incomplete paths are listed under extensions', () => {
	const registered = [
		{ name: 'a', script_path: 'jobs.get' },
		{ name: 'b', script_path: 'jobs.get' },
		{ name: 'c', script_path: 'x.y' },
		{ name: 'd', script_path: 'x.y.z' },
		{ name: 'e', script_path: 'invalid' },
	];

	assert.deepEqual(
		search_tools(registered, '').map((t) => t.name),
		registered.map((t) => 'extensions.' + t.name),
	);
	assert.ok(!api(registered).includes('tools.jobs.get'));
});

void test('an empty tool list says so', () => {
	assert.equal(api([]), 'No tools are available in this script.');
});
