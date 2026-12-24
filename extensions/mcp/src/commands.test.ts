import { rejects } from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { mcp_command } from './commands.ts';
import { McpSession } from './session.ts';
import { oauth_file } from './test/oauth.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-mcp-cmd-'));
	writeFileSync(
		join(dir, 'mcp.json'),
		JSON.stringify({
			mcpServers: {
				local: { command: 'unused', enabled: false },
				remote: { url: 'http://127.0.0.1:9/mcp', enabled: false },
			},
		}),
	);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function session() {
	const s = new McpSession({
		cwd: dir,
		files: {
			user: join(dir, 'mcp.json'),
			project: join(dir, 'none.json'),
		},
		env: {},
		oauth_file: oauth_file(dir),
	});

	await s.start();

	return s;
}

const text = (args: string, s: McpSession) =>
	mcp_command(
		args,
		{ session: s, open_url: async () => false },
		async () => {
			throw new Error('Unexpected panel');
		},
		new AbortController().signal,
	);

test('/mcp lists the servers and the actions', async () => {
	const report = await text('', await session());

	expect(report).toMatchObject({
		title: 'MCP servers',
		sections: [
			{
				rows: expect.arrayContaining([
					expect.objectContaining({
						label: 'local',
						value: 'disabled',
						detail: 'user • codemode',
					}),
				]),
			},
		],
		actions: [
			{ command: '/mcp reconnect|enable|disable' },
			{ command: '/mcp login|logout' },
		],
	});
});

test('/mcp disable says where it saved the choice', async () => {
	const s = await session();

	expect(await text('disable remote', s)).toBe(
		`remote (user): disabled. Saved in ${join(dir, 'mcp.json')}`,
	);
});

test('/mcp rejects invalid actions before opening a panel', async () => {
	const s = await session();

	await rejects(text('login local', s), /local is a local server/);
	await rejects(text('login', s), /Usage: \/mcp/);
	await rejects(text('frob remote', s), /Usage: \/mcp/);
	await rejects(text('reconnect nope', s), /No MCP server nope/);
});

test('/mcp logout without a stored sign-in says so', async () => {
	expect(await text('logout remote', await session())).toBe(
		'No sign-in was stored for remote.',
	);
});
