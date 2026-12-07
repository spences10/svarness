import { afterEach, beforeEach, expect, test } from 'bun:test';
import { McpSession } from '@svarness/mcp';
import { rejects } from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mcp_command } from './commands';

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
		oauth_path: join(dir, 'mcp-auth.json'),
	});

	await s.start();

	return s;
}

const text = async (args: string, s?: McpSession) => {
	const result = await mcp_command(args, s);

	return result.kind === 'message' ? result.text : result.kind;
};

test('/mcp lists the servers and the actions', async () => {
	const report = await text('', await session());

	expect(report).toContain('- local (user, direct): disabled');
	expect(report).toContain(
		'/mcp reconnect|enable|disable|login|logout',
	);
	expect(await text('')).toBe('MCP servers are not available here.');
});

test('/mcp disable says it lasts for this session', async () => {
	const s = await session();

	expect(await text('disable remote', s)).toBe(
		'remote (user): disabled · for this session; set "enabled" in mcp.json to keep it.',
	);
});

test('/mcp login opens the panel for a remote server only', async () => {
	const s = await session();

	expect(await mcp_command('login remote', s)).toEqual({
		kind: 'panel',
		panel: 'login:remote',
	});
	await rejects(
		mcp_command('login local', s),
		/local is a local server/,
	);
	await rejects(mcp_command('login', s), /Usage: \/mcp/);
	await rejects(mcp_command('frob remote', s), /Usage: \/mcp/);
	await rejects(
		mcp_command('reconnect nope', s),
		/No MCP server nope/,
	);
});

test('/mcp logout without a stored sign-in says so', async () => {
	expect(await text('logout remote', await session())).toBe(
		'No sign-in was stored for remote.',
	);
});
