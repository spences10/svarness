import { McpHttpError } from '@earendil-works/pi-mcp';
import { createInMemoryTransportPair } from '@earendil-works/pi-mcp/testing';
import type { ExtensionJsonObject } from 'svarness';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as v from 'valibot';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { json_object, type McpServer } from './config.ts';
import { resource_tools, type ResourceServer } from './resources.ts';
import { McpSession } from './session.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'mcp-resources-'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const signal = new AbortController().signal;

type Answer = (
	method: string,
	params: ExtensionJsonObject,
) => ExtensionJsonObject;

function reply(
	capabilities: ExtensionJsonObject,
	answer: Answer,
	method: string,
	params: ExtensionJsonObject,
): ExtensionJsonObject {
	if (method === 'initialize')
		return {
			protocolVersion: params.protocolVersion ?? null,
			capabilities,
			serverInfo: { name: 'fake', version: '1' },
		};

	if (method === 'tools/list') return { tools: [] };

	return answer(method, params);
}

function fake_server(
	capabilities: ExtensionJsonObject,
	answer: Answer,
) {
	const pair = createInMemoryTransportPair();

	void pair.server.start();
	pair.server.onMessage((message) => {
		if (!('method' in message) || !('id' in message)) return;
		const params = v.parse(json_object, message.params ?? {});

		const result = reply(
			capabilities,
			answer,
			message.method,
			params,
		);

		void pair.server.send({ jsonrpc: '2.0', id: message.id, result });
	});

	return pair.client;
}

const docs_server = () =>
	fake_server(
		{ tools: {}, resources: {} },
		(method, params): ExtensionJsonObject => {
			if (method === 'resources/list')
				return params.cursor === undefined
					? {
							resources: [
								{
									uri: 'file:///a.md',
									name: 'a',
									mimeType: 'text/markdown',
								},
								{ uri: 'ui://app', name: 'app' },
								{
									uri: 'file:///b.html',
									name: 'b',
									mimeType: 'text/html;profile=mcp-app',
								},
							],
							nextCursor: 'two',
						}
					: { resources: [{ uri: 'file:///c.md', name: 'c' }] };

			if (method === 'resources/templates/list')
				return {
					resourceTemplates: [
						{ uriTemplate: 'file:///{path}', name: 'file' },
						{ uriTemplate: 'ui://{x}', name: 'app' },
					],
				};

			if (method === 'resources/read')
				return {
					contents:
						params.uri === 'file:///pic.png'
							? [
									{
										uri: 'file:///pic.png',
										mimeType: 'image/png',
										blob: 'eA==',
									},
								]
							: [
									{
										uri: params.uri ?? '',
										text: `text of ${v.parse(v.string(), params.uri)}`,
									},
								],
				};

			return {};
		},
	);

function session(
	servers: Record<string, () => ReturnType<typeof docs_server>>,
) {
	const path = join(dir, 'user.json');

	writeFileSync(
		path,
		JSON.stringify({
			mcpServers: Object.fromEntries(
				Object.keys(servers).map((name) => [
					name,
					{ command: 'unused' },
				]),
			),
		}),
	);

	return new McpSession({
		cwd: dir,
		files: { user: path, project: join(dir, 'none.json') },
		env: {},
		create_transport: (server: McpServer) => servers[server.name]!(),
	});
}

const tool = (s: McpSession, name: string) =>
	s.tools().find((t) => t.name === name)!;

test('resources: tools are offered only when a server has resources', async () => {
	const s = session({
		plain: () => fake_server({ tools: {} }, () => ({})),
	});

	await s.start();
	expect(s.tools()).toEqual([]);
	await s.stop();

	const t = session({ docs: docs_server });

	await t.start();
	expect(t.tools().map((x) => x.name)).toEqual([
		'list_mcp_resources',
		'list_mcp_resource_templates',
		'read_mcp_resource',
	]);
	for (const tool of t.tools()) {
		expect(tool.expandable).toBeUndefined();
		expect(tool.label).toBeUndefined();
	}
	await t.stop();
});

test('resources: the tools take the widest exposure of the servers with resources', async () => {
	const exposures = async (entries: Record<string, string>) => {
		const s = session(
			Object.fromEntries(
				Object.keys(entries).map((name) => [name, docs_server]),
			),
		);

		writeFileSync(
			join(dir, 'user.json'),
			JSON.stringify({
				mcpServers: Object.fromEntries(
					Object.entries(entries).map(([name, exposure]) => [
						name,
						{ command: 'unused', exposure },
					]),
				),
			}),
		);
		await s.start();

		const reach = s
			.tools()
			.filter((t) => t.name.includes('resource'))
			.map((t) => t.codemode);

		await s.stop();

		return reach;
	};

	expect(await exposures({ a: 'codemode', b: 'direct' })).toEqual(
		Array(3).fill('also'),
	);
	expect(await exposures({ a: 'codemode', b: 'hidden' })).toEqual(
		Array(3).fill('only'),
	);
	expect(await exposures({ a: 'hidden' })).toEqual([]);
});

test('resources: list one page with server and cursor, skipping apps', async () => {
	const s = session({ docs: docs_server });

	await s.start();
	const list = tool(s, 'list_mcp_resources');

	const first = JSON.parse(
		(await list.run({ server: 'docs' }, signal)).text,
	);

	expect(first.nextCursor).toBe('two');
	expect(first.resources).toEqual([
		{
			server: 'docs',
			uri: 'file:///a.md',
			name: 'a',
			mimeType: 'text/markdown',
		},
	]);

	const next = JSON.parse(
		(await list.run({ server: 'docs', cursor: 'two' }, signal)).text,
	);

	expect(next.resources.map((r: { uri: string }) => r.uri)).toEqual([
		'file:///c.md',
	]);
	expect(next.nextCursor).toBeUndefined();
	await s.stop();
});

test('resources: list without server follows every page of every server', async () => {
	const s = session({ docs: docs_server, more: docs_server });

	await s.start();

	const all = JSON.parse(
		(await tool(s, 'list_mcp_resources').run({}, signal)).text,
	);

	expect(
		all.resources.map((r: { server: string; uri: string }) => [
			r.server,
			r.uri,
		]),
	).toEqual([
		['docs', 'file:///a.md'],
		['docs', 'file:///c.md'],
		['more', 'file:///a.md'],
		['more', 'file:///c.md'],
	]);

	const templates = JSON.parse(
		(
			await tool(s, 'list_mcp_resource_templates').run(
				{ server: 'more' },
				signal,
			)
		).text,
	);

	expect(templates.resourceTemplates).toEqual([
		{ server: 'more', uriTemplate: 'file:///{path}', name: 'file' },
	]);
	await s.stop();
});

test('resources: read text as text, binary as a placeholder', async () => {
	const s = session({ docs: docs_server });

	await s.start();
	const read = tool(s, 'read_mcp_resource');

	expect(
		await read.run({ server: 'docs', uri: 'file:///a.md' }, signal),
	).toEqual({ text: 'text of file:///a.md' });
	expect(
		(
			await read.run(
				{ server: 'docs', uri: 'file:///pic.png' },
				signal,
			)
		).text,
	).toBe('[image/png content of file:///pic.png: not shown]');
	await s.stop();
});

test('resources: bad arguments are error results', async () => {
	const s = session({ docs: docs_server });

	await s.start();
	const read = tool(s, 'read_mcp_resource');

	expect((await read.run({ server: 'docs' }, signal)).is_error).toBe(
		true,
	);
	expect(
		(await read.run({ server: 'nope', uri: 'x' }, signal)).text,
	).toContain('No MCP server named nope');
	expect(
		(
			await tool(s, 'list_mcp_resources').run(
				{ server: 'nope' },
				signal,
			)
		).is_error,
	).toBe(true);
	await s.stop();
});

function flaky(statuses: number[]) {
	let calls = 0;

	const server: ResourceServer = {
		name: 'flaky',
		client: {
			serverCapabilities: { resources: {} },
			listResources: async () => [],
			listResourcesPage: async () => ({ resources: [] }),
			listResourceTemplates: async () => [],
			listResourceTemplatesPage: async () => ({
				resourceTemplates: [],
			}),
			readResource: async (uri) => {
				const status = statuses[calls++];

				if (status !== undefined)
					throw new McpHttpError(status, `HTTP ${status}`);

				return { contents: [{ uri, text: 'ok' }] };
			},
		},
	};

	return {
		read: resource_tools([server]).find(
			(t) => t.name === 'read_mcp_resource',
		)!,
		calls: () => calls,
	};
}

test('resources: a read is retried once after 429 or 5xx, not after 404', async () => {
	const args = { server: 'flaky', uri: 'x://y' };

	const once = flaky([503]);

	expect((await once.read.run(args, signal)).text).toBe('ok');
	expect(once.calls()).toBe(2);

	const twice = flaky([429, 500]);

	expect((await twice.read.run(args, signal)).is_error).toBe(true);
	expect(twice.calls()).toBe(2);

	const missing = flaky([404]);

	expect((await missing.read.run(args, signal)).is_error).toBe(true);
	expect(missing.calls()).toBe(1);
});
