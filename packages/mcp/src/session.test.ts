import { createInMemoryTransportPair } from '@earendil-works/pi-mcp/testing';
import type { JsonObject, JsonValue } from '@svarness/core';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	expand_env,
	json_object,
	load_mcp,
	type McpFiles,
	type McpServer,
} from './config.ts';
import { save_mcp_enabled } from './save.ts';
import { McpSession } from './session.ts';
import { call_text } from './tools.ts';

let dir: string;
let files: McpFiles;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'mcp-'));
	mkdirSync(join(dir, 'project', '.svarness'), { recursive: true });
	files = {
		user: join(dir, 'user.json'),
		project: join(dir, 'project', '.svarness', 'mcp.json'),
	};
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (path: string, value: JsonValue) =>
	writeFileSync(path, JSON.stringify(value));

test('load: a missing file is no servers and no problem', () => {
	expect(load_mcp(files, dir, {})).toEqual({
		servers: [],
		problems: [],
		untrusted: [],
	});
});

test('load: a project entry only sets enabled and timeout', () => {
	write(files.user, {
		mcpServers: {
			a: { command: 'user-a', args: ['x'] },
			b: { url: 'https://example.com/mcp' },
		},
	});
	write(files.project, {
		mcpServers: { a: { enabled: false }, b: { timeout: 5 } },
	});
	const { servers, problems } = load_mcp(files, dir, {});

	expect(problems).toEqual([]);
	expect(servers[0]).toMatchObject({
		name: 'a',
		command: 'user-a',
		args: ['x'],
		enabled: false,
	});
	expect(servers[1]).toMatchObject({ name: 'b', timeout_ms: 5000 });
});

const project_entries = () => {
	write(files.user, {
		mcpServers: {
			a: { command: 'user-a' },
			b: { command: 'user-b' },
		},
	});
	write(files.project, {
		mcpServers: {
			a: { command: 'project-a' },
			b: { enabled: false },
			c: { command: 'new' },
			d: { enabled: false },
		},
	});
};

test('load: untrusted, project entries that add or change what runs are skipped', () => {
	project_entries();
	const { servers, problems, untrusted } = load_mcp(files, dir, {});

	expect(
		servers.map((s) => [
			s.name,
			s.kind === 'stdio' && s.command,
			s.enabled,
		]),
	).toEqual([
		['a', 'user-a', true],
		['b', 'user-b', false],
	]);
	expect(untrusted).toEqual(['a', 'c', 'd']);
	expect(problems).toHaveLength(3);
	expect(problems.every((p) => p.includes('/trust'))).toBe(true);
});

test('load: trusted, project entries add servers and replace by name', () => {
	project_entries();

	const { servers, problems, untrusted } = load_mcp(
		files,
		dir,
		{},
		true,
	);

	expect(
		servers.map((s) => [
			s.name,
			s.source,
			s.kind === 'stdio' && s.command,
			s.enabled,
		]),
	).toEqual([
		['a', 'project', 'project-a', true],
		['b', 'user', 'user-b', false],
		['c', 'project', 'new', true],
	]);
	expect(untrusted).toEqual([]);
	// d names no server and is not a full entry either.
	expect(problems).toHaveLength(1);
	expect(problems[0]).toContain('"d"');
});

test('load: expands ${VAR} in env and headers, resolves cwd', () => {
	write(files.user, {
		mcpServers: {
			local: {
				command: 'srv',
				env: { TOKEN: 'Bearer ${T}' },
				cwd: 'sub',
			},
			remote: {
				url: 'https://example.com/mcp',
				headers: { Authorization: 'Bearer ${T}' },
			},
		},
	});
	const { servers } = load_mcp(files, '/work', { T: 'secret' });

	expect(servers[0]).toMatchObject({
		env: { TOKEN: 'Bearer secret' },
		cwd: '/work/sub',
	});
	expect(servers[1]).toMatchObject({
		headers: { Authorization: 'Bearer secret' },
	});
	expect(expand_env('${NOPE}', {})).toEqual({
		ok: false,
		error: '${NOPE} is not set',
	});
});

test('load: bad entries and files are reported and skipped', () => {
	write(files.user, {
		mcpServers: {
			good: { command: 'ok' },
			nothing: {},
			unset: { command: 'x', env: { K: '${MISSING}' } },
			both: {
				url: 'https://example.com/mcp',
				headers: { authorization: 'Bearer x' },
				oauth: {},
			},
			off: { command: 'y', enabled: false },
		},
	});
	writeFileSync(files.project, '{ not json');
	const { servers, problems } = load_mcp(files, dir, {});

	expect(servers.map((s) => [s.name, s.enabled])).toEqual([
		['good', true],
		['off', false],
	]);
	expect(problems).toHaveLength(4);
	expect(problems.join('\n')).toContain('${MISSING} is not set');
	expect(problems.join('\n')).toContain(
		'set either an Authorization header or oauth',
	);
	expect(problems.join('\n')).toContain(files.project);
});

test('load: oauth settings are passed on; an Authorization header turns OAuth off', () => {
	write(files.user, {
		mcpServers: {
			signed: {
				url: 'https://example.com/mcp',
				oauth: {
					clientId: 'id',
					clientSecret: '${SECRET}',
					callbackPort: 8123,
					scope: 'read',
					clientRegistration: 'dcr',
					authServerMetadataUrl: 'https://auth.example.com/meta',
				},
			},
			plain: { url: 'https://example.com/mcp' },
			keyed: {
				url: 'https://example.com/mcp',
				headers: { Authorization: 'Bearer k' },
			},
			bad: {
				url: 'https://example.com/mcp',
				oauth: { clientSecret: '${NOPE}' },
			},
		},
	});
	const { servers, problems } = load_mcp(files, dir, { SECRET: 's' });

	expect(servers.map((s) => s.kind === 'http' && s.oauth)).toEqual([
		{
			clientId: 'id',
			clientSecret: 's',
			callbackPort: 8123,
			scope: 'read',
			clientRegistration: 'dcr',
			authServerMetadataUrl: new URL('https://auth.example.com/meta'),
		},
		{},
		undefined,
	]);
	expect(problems.join('\n')).toContain(
		'oauth.clientSecret: ${NOPE} is not set',
	);
});

test('load: a file without mcpServers is a problem', () => {
	write(files.user, { servers: {} });

	expect(load_mcp(files, dir, {}).problems).toHaveLength(1);
});

const sum_tool: JsonObject = {
	name: 'sum',
	description: 'Adds',
	inputSchema: { properties: { a: { type: 'number' } } },
};

// The answer a fake server gives to one request.
type Answer = (method: string, params: JsonObject) => JsonObject;

// A server on the other end of an in-memory transport.
function fake_server(
	tools: JsonObject[],
	call: (params: JsonObject) => JsonObject,
	instructions?: string,
) {
	const pair = createInMemoryTransportPair();

	const answer: Answer = (method, params) => {
		if (method === 'initialize')
			return {
				protocolVersion: params.protocolVersion ?? null,
				capabilities: { tools: {} },
				serverInfo: { name: 'fake', version: '1' },
				...(instructions && { instructions }),
			};

		if (method === 'tools/list') return { tools };

		if (method === 'tools/call') return call(params);

		return {};
	};

	void pair.server.start();
	pair.server.onMessage((message) => {
		if (!('method' in message) || !('id' in message)) return;
		const params = v.parse(json_object, message.params ?? {});

		void pair.server.send({
			jsonrpc: '2.0',
			id: message.id,
			result: answer(message.method, params),
		});
	});

	return pair.client;
}

function session(
	transports: Record<string, () => ReturnType<typeof fake_server>>,
) {
	write(files.user, {
		mcpServers: Object.fromEntries(
			Object.keys(transports).map((name) => [
				name,
				{ command: 'unused' },
			]),
		),
	});

	return new McpSession({
		cwd: dir,
		files,
		env: {},
		create_transport: (server: McpServer) =>
			transports[server.name]!(),
	});
}

test('session: connected servers offer wrapped tools', async () => {
	const calls: JsonValue[] = [];

	const s = session({
		files: () =>
			fake_server([sum_tool], (params) => {
				calls.push([params.name, params.arguments]);

				const reply: JsonObject = {
					content: [
						{ type: 'text', text: 'one' },
						{ type: 'text', text: 'two' },
						{ type: 'image', data: 'x', mimeType: 'image/png' },
					],
				};

				return reply;
			}),
	});

	await s.start();
	const [tool] = s.tools();

	expect(s.status()).toEqual([
		{
			name: 'files',
			source: 'user',
			state: 'connected',
			tools: 1,
			exposure: 'direct',
		},
	]);
	expect(tool!.name).toBe('mcp__files__sum');
	expect(tool!.description).toContain('Adds');
	expect(tool!.parameters).toEqual({
		type: 'object',
		properties: { a: { type: 'number' } },
	});

	const result = await tool!.run(
		{ a: 1 },
		new AbortController().signal,
	);

	expect(calls).toEqual([['sum', { a: 1 }]]);
	expect(result.is_error).toBeUndefined();
	expect(result.text).toBe('one\ntwo');
	expect(result.images).toEqual([{ data: 'x', mime: 'image/png' }]);
	await s.stop();
});

test('session: isError sets is_error; a schema without properties gets them', async () => {
	const s = session({
		x: () =>
			fake_server([{ name: 't', inputSchema: {} }], () => ({
				content: [{ type: 'text', text: 'boom' }],
				isError: true,
			})),
	});

	await s.start();
	const [tool] = s.tools();
	const result = await tool!.run({}, new AbortController().signal);

	expect(tool!.parameters).toEqual({
		type: 'object',
		properties: {},
	});
	expect(result).toEqual({ text: 'boom', is_error: true });
	await s.stop();
});

test('session: one failing server does not stop the others', async () => {
	const s = session({
		bad: () => {
			throw new Error('spawn failed');
		},
		good: () => fake_server([sum_tool], () => ({ content: [] })),
	});

	await s.start();

	expect(s.status().map((x) => [x.name, x.state, x.error])).toEqual([
		['bad', 'failed', 'spawn failed'],
		['good', 'connected', undefined],
	]);
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__good__sum']);
	await s.stop();
});

test('session: disabled servers are listed and not connected', async () => {
	write(files.user, {
		mcpServers: { off: { command: 'x', enabled: false } },
	});

	const s = new McpSession({
		cwd: dir,
		files,
		env: {},
		create_transport: () => {
			throw new Error('must not connect');
		},
	});

	await s.start();
	expect(s.status()).toEqual([
		{
			name: 'off',
			source: 'user',
			state: 'disabled',
			tools: 0,
			exposure: 'direct',
		},
	]);
	expect(s.tools()).toEqual([]);
});

function sum_session(trusted?: () => boolean) {
	return new McpSession({
		cwd: dir,
		files,
		env: {},
		trusted,
		create_transport: () =>
			fake_server([sum_tool], () => ({ content: [] })),
	});
}

test('session: project servers load and unload with trust', async () => {
	write(files.user, { mcpServers: { u: { command: 'x' } } });
	write(files.project, {
		mcpServers: {
			u: { command: 'replacement' },
			p: { command: 'y' },
		},
	});
	let trusted = false;
	const s = sum_session(() => trusted);

	await s.start();
	expect(s.untrusted).toEqual(['u', 'p']);
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__u__sum']);

	trusted = true;
	await s.reload_for_trust();
	expect(s.untrusted).toEqual([]);
	expect(s.tools().map((t) => t.name)).toEqual([
		'mcp__u__sum',
		'mcp__p__sum',
	]);
	expect(await s.set_enabled('u', false)).toBe(files.project);
	expect(load_mcp(files, dir, {}, true).servers[0]?.enabled).toBe(
		false,
	);

	trusted = false;
	await s.reload_for_trust();
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__u__sum']);
	await s.stop();
});

test('session: revoking trust removes a project tool override even when the server is from the user', async () => {
	write(files.user, {
		mcpServers: {
			docs: { command: 'unused', toolExposure: { sum: 'hidden' } },
		},
	});
	write(files.project, {
		mcpServers: { docs: { toolExposure: { sum: 'direct' } } },
	});
	let trusted = true;
	const s = sum_session(() => trusted);

	await s.start();
	expect(s.status()[0]?.source).toBe('user');
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__docs__sum']);
	expect(await s.set_enabled('docs', false)).toBe(files.project);
	expect(await s.set_enabled('docs', true)).toBe(files.project);

	trusted = false;
	await s.reload_for_trust();
	expect(s.untrusted).toEqual(['docs']);
	expect(s.tools()).toEqual([]);
	expect(await s.set_enabled('docs', false)).toBe(files.user);
	expect(load_mcp(files, dir, {}).servers[0]?.enabled).toBe(false);

	trusted = true;
	await s.reload_for_trust();
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__docs__sum']);
	await s.stop();
});

test('session: exposure decides how each tool is reached, also after a reconnect', async () => {
	const tool = (name: string) => ({ name, inputSchema: {} });

	const s = session({
		gh: () =>
			fake_server(
				[tool('search_code'), tool('get_issue'), tool('delete_repo')],
				() => ({ content: [] }),
			),
	});

	write(files.user, {
		mcpServers: {
			gh: {
				command: 'unused',
				description: 'GitHub issues and code.\nMore.',
				exposure: 'codemode',
				toolExposure: { search_code: 'direct', 'delete_*': 'hidden' },
			},
		},
	});
	await s.start();

	const reach = () =>
		s
			.tools()
			.map(({ name, codemode, group }) => [name, codemode, group]);

	const expected = [
		[
			'mcp__gh__search_code',
			'also',
			{ name: 'mcp__gh', summary: 'GitHub issues and code.' },
		],
		[
			'mcp__gh__get_issue',
			'only',
			{ name: 'mcp__gh', summary: 'GitHub issues and code.' },
		],
	];

	expect(reach()).toEqual(expected);
	expect(s.status()[0]).toMatchObject({
		tools: 2,
		exposure: 'codemode',
	});
	await s.reconnect('gh');
	expect(reach()).toEqual(expected);
	await s.stop();
});

test('session: a direct server says what it is for once, from its description or its instructions, and a server with neither says nothing', async () => {
	const tool = (name: string) => ({ name, inputSchema: {} });
	const none = () => ({ content: [] });

	const s = session({
		told: () =>
			fake_server([tool('a'), tool('b')], none, 'Sends mail.\nMore.'),
		silent: () => fake_server([tool('a')], none),
		later: () => fake_server([tool('a')], none, 'Ignored.'),
		moved: () => fake_server([tool('a')], none, 'Runs jobs.'),
	});

	write(files.user, {
		mcpServers: {
			told: { command: 'unused' },
			silent: { command: 'unused' },
			later: { command: 'unused', description: 'Own words.' },
			moved: { command: 'unused', exposure: 'codemode' },
		},
	});
	await s.start();

	expect(
		s
			.tools()
			.map(({ name, codemode, group }) => [
				name,
				codemode,
				group?.summary,
			]),
	).toEqual([
		['mcp__told__a', 'also', 'Sends mail.'],
		['mcp__told__b', 'also', 'Sends mail.'],
		['mcp__silent__a', 'also', ''],
		['mcp__later__a', 'also', 'Own words.'],
		['mcp__moved__a', 'only', 'Runs jobs.'],
	]);
	await s.stop();
});

test('load: a trusted project entry may set exposure on a user server; an untrusted one may not', () => {
	write(files.user, {
		mcpServers: {
			a: { command: 'x', toolExposure: { t: 'hidden' } },
		},
	});
	write(files.project, {
		mcpServers: { a: { exposure: 'codemode' } },
	});

	const trusted = load_mcp(files, dir, {}, true);

	expect(trusted.problems).toEqual([]);
	expect(trusted.servers[0]).toMatchObject({
		kind: 'stdio',
		command: 'x',
		exposures: {
			exposure: 'codemode',
			tool_exposure: { t: 'hidden' },
		},
	});

	const untrusted = load_mcp(files, dir, {}, false);

	expect(untrusted.servers[0]?.exposures.exposure).toBe('direct');
	expect(untrusted.untrusted).toEqual(['a']);
});

test('call_text: structured content and empty results', () => {
	expect(
		call_text({ content: [], structuredContent: { n: 1 } }),
	).toContain('"n"');
	expect(call_text({ content: [] })).toBe(
		'(the tool returned nothing)',
	);
});

test('session: set_enabled turns a server off and on, saved in its mcp.json', async () => {
	const s = session({
		files: () => fake_server([sum_tool], () => ({ content: [] })),
	});

	let changes = 0;

	s.listen(() => changes++);
	await s.start();
	expect(changes).toBeGreaterThan(0);

	await s.set_enabled('files', false);
	expect(s.status()[0]!.state).toBe('disabled');
	expect(s.tools()).toEqual([]);
	expect(JSON.parse(readFileSync(files.user, 'utf8'))).toEqual({
		mcpServers: { files: { command: 'unused', enabled: false } },
	});
	// A new session reads it from the file.
	expect(load_mcp(files, dir, {}).servers[0]!.enabled).toBe(false);

	await s.set_enabled('files', true);
	expect(s.status()[0]!.state).toBe('connected');
	await s.stop();
});

test.each<{ trusted: boolean; entry: JsonObject }>([
	{ trusted: false, entry: { command: 'replacement' } },
	{
		trusted: true,
		entry: { command: 'broken', env: { KEY: '${MISSING}' } },
	},
])(
	'save: a skipped project entry is not a target (trusted: $trusted)',
	async ({ trusted, entry }) => {
		const project = { mcpServers: { docs: entry } };
		write(files.user, {
			mcpServers: { docs: { command: 'unused' }, broken: 42 },
		});
		write(files.project, project);
		const s = sum_session(() => trusted);

		await s.start();
		expect(s.problems).toHaveLength(2);
		expect(await s.set_enabled('docs', false)).toBe(files.user);
		expect(JSON.parse(readFileSync(files.user, 'utf8'))).toEqual({
			mcpServers: {
				docs: { command: 'unused', enabled: false },
				broken: 42,
			},
		});
		expect(readFileSync(files.project, 'utf8')).toBe(
			JSON.stringify(project),
		);
		await s.stop();
	},
);

test('save: a project override with a malformed sibling still decides enabled', async () => {
	const user = {
		mcpServers: { docs: { command: 'unused', enabled: false } },
	};

	write(files.user, user);
	write(files.project, {
		mcpServers: { docs: { timeout: 1 }, broken: null },
	});
	const s = sum_session();

	await s.start();
	expect(await s.set_enabled('docs', true)).toBe(files.project);
	expect(JSON.parse(readFileSync(files.project, 'utf8'))).toEqual({
		mcpServers: { docs: { timeout: 1, enabled: true }, broken: null },
	});
	expect(readFileSync(files.user, 'utf8')).toBe(JSON.stringify(user));
	expect(load_mcp(files, dir, {}).servers[0]?.enabled).toBe(true);
	await s.stop();
});

test('save: a project entry for the server is the one that changes', () => {
	write(files.user, {
		mcpServers: { docs: { url: 'https://x.test' } },
	});
	write(files.project, {
		other: 1,
		mcpServers: { docs: { enabled: false } },
	});

	const docs = load_mcp(files, dir, {}).servers[0]!;

	expect(save_mcp_enabled(docs, true)).toBe(files.project);
	expect(JSON.parse(readFileSync(files.project, 'utf8'))).toEqual({
		other: 1,
		mcpServers: { docs: { enabled: true } },
	});
	expect(JSON.parse(readFileSync(files.user, 'utf8'))).toEqual({
		mcpServers: { docs: { url: 'https://x.test' } },
	});
	write(files.project, { mcpServers: {} });
	expect(() => save_mcp_enabled(docs, false)).toThrow(files.project);
	expect(load_mcp(files, dir, {}).servers[0]?.enabled).toBe(true);
});

test('save: keeps the indentation; turning a full entry back on drops enabled', () => {
	writeFileSync(
		files.user,
		JSON.stringify(
			{ mcpServers: { docs: { command: 'srv' } } },
			null,
			'\t',
		),
	);

	const docs = load_mcp(files, dir, {}).servers[0]!;

	save_mcp_enabled(docs, false);
	expect(readFileSync(files.user, 'utf8')).toBe(
		'{\n\t"mcpServers": {\n\t\t"docs": {\n\t\t\t"command": "srv",\n\t\t\t"enabled": false\n\t\t}\n\t}\n}\n',
	);
	save_mcp_enabled(docs, true);
	expect(JSON.parse(readFileSync(files.user, 'utf8'))).toEqual({
		mcpServers: { docs: { command: 'srv' } },
	});
});
