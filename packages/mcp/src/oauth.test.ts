// OAuth sign-in against a fake MCP server and authorization server on
// loopback: discovery, client registration, the browser redirect (or a
// pasted address), the code exchange, and the stored tokens.
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	start_fake_oauth_server,
	type FakeOAuthServer,
} from './fake-oauth-server.ts';
import {
	forget_mcp_sign_in,
	mcp_oauth_store,
} from './oauth-store.ts';
import {
	mcp_auth_path,
	stored_secrets,
} from '@svarness/model/auth-file';
import { McpSession } from './session.ts';

let dir: string;
let server: FakeOAuthServer;

beforeEach(async () => {
	dir = mkdtempSync(join(tmpdir(), 'mcp-oauth-'));
	server = await start_fake_oauth_server();
	writeFileSync(
		join(dir, 'mcp.json'),
		JSON.stringify({
			mcpServers: {
				remote: { url: server.url, oauth: { scope: 'tools' } },
				local: { command: 'unused', enabled: false },
			},
		}),
	);
});

afterEach(async () => {
	await server.stop();
	rmSync(dir, { recursive: true, force: true });
});

const auth_path = () => join(dir, 'auth.json');

function session(project = join(dir, 'none.json'), trusted = false) {
	return new McpSession({
		cwd: dir,
		files: { user: join(dir, 'mcp.json'), project },
		env: {},
		trusted: () => trusted,
		oauth_path: mcp_auth_path(auth_path()),
	});
}

// Signs in through the loopback redirect, as a browser on this machine.
const browser = {
	open: (url: string) => void fetch(url),
	paste: () => new Promise<undefined>(() => undefined),
};

const state_of = (s: McpSession, name: string) =>
	s.status().find((x) => x.name === name)?.state;

test('a server that asks for sign-in shows it instead of failing', async () => {
	const s = session();

	await s.start();

	expect(s.status()[0]).toEqual({
		name: 'remote',
		source: 'user',
		state: 'sign-in',
		tools: 0,
		exposure: 'direct',
	});
	await s.stop();
});

test('sign-in through the loopback redirect stores tokens 0600 and connects', async () => {
	const s = session();
	const opened: string[] = [];

	await s.start();
	await s.sign_in('remote', {
		// The browser: follows the redirect back to the loopback server.
		open(url) {
			opened.push(url);
			void fetch(url);
		},
		paste: () => new Promise(() => undefined),
	});

	expect(new URL(opened[0]!).searchParams.get('scope')).toBe('tools');
	expect(state_of(s, 'remote')).toBe('connected');
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__remote__echo']);

	const path = mcp_auth_path(auth_path());

	expect(statSync(path).mode & 0o777).toBe(0o600);
	expect(readFileSync(path, 'utf8')).toContain('access-code-1');
	expect(stored_secrets(auth_path())).toEqual([
		'access-code-1',
		'refresh-1',
	]);
	await s.stop();

	// A new session connects with the stored token, without sign-in.
	const again = session();

	await again.start();
	expect(state_of(again, 'remote')).toBe('connected');
	await again.stop();
});

test('sign-in takes a pasted redirect address, for a browser elsewhere', async () => {
	const s = session();

	await s.start();
	let page = '';

	await s.sign_in('remote', {
		open: (url) => (page = url),
		// The address the browser ended on, without reaching loopback.
		async paste() {
			const answer = await fetch(page, { redirect: 'manual' });

			return answer.headers.get('location') ?? '';
		},
	});

	expect(state_of(s, 'remote')).toBe('connected');
	await s.stop();
});

test('cancelling a sign-in stops it and stores nothing', async () => {
	const s = session();
	const controller = new AbortController();

	await s.start();

	const signing = s.sign_in('remote', {
		open: () => controller.abort(),
		paste: () => new Promise(() => undefined),
		signal: controller.signal,
	});

	await rejects(signing);
	expect(stored_secrets(auth_path())).toEqual([]);
	await s.stop();
});

test('sign-out forgets the tokens and the server asks again', async () => {
	const s = session();

	await s.start();
	await s.sign_in('remote', {
		open: (url) => void fetch(url),
		paste: () => new Promise(() => undefined),
	});
	expect(await s.sign_out('remote')).toBe(true);
	expect(state_of(s, 'remote')).toBe('sign-in');
	expect(s.tools()).toEqual([]);
	expect(await s.sign_out('remote')).toBe(false);
	await s.stop();
});

test('local servers and unknown names cannot sign in', async () => {
	const s = session();

	await s.start();
	expect(() => s.check_sign_in('local')).toThrow('local server');
	expect(() => s.check_sign_in('nope')).toThrow('No MCP server nope');
	await s.stop();
});

test('enable, disable and reconnect keep the sign-in', async () => {
	const s = session();

	await s.start();
	await s.sign_in('remote', {
		open: (url) => void fetch(url),
		paste: () => new Promise(() => undefined),
	});
	await s.set_enabled('remote', false);
	expect(state_of(s, 'remote')).toBe('disabled');
	expect(s.tools()).toEqual([]);

	await s.set_enabled('remote', true);
	expect(state_of(s, 'remote')).toBe('connected');

	await s.reconnect('remote');
	// The tool keeps its name: the old connection's names were freed.
	expect(s.tools().map((t) => t.name)).toEqual(['mcp__remote__echo']);
	await s.stop();
});

test('forget_mcp_sign_in on a missing file is false', () => {
	expect(
		forget_mcp_sign_in(join(dir, 'missing.json'), 'x', 'https://x'),
	).toBe(false);
});

test('a refresh lock left by a dead process is taken over', async () => {
	const path = mcp_auth_path(auth_path());
	const old = new Date(Date.now() - 120_000);

	writeFileSync(`${path}.lock`, '1');
	utimesSync(`${path}.lock`, old, old);

	expect(
		await mcp_oauth_store(path, 'remote', server.url).withRefreshLock(
			async () => 'ran',
		),
	).toBe('ran');
	expect(existsSync(`${path}.lock`)).toBe(false);
});

test('a trusted project server with a user server name keeps its own sign-in', async () => {
	const other = await start_fake_oauth_server();
	const project = join(dir, 'project.json');

	writeFileSync(
		project,
		JSON.stringify({ mcpServers: { remote: { url: other.url } } }),
	);

	const user = session();

	await user.start();
	await user.sign_in('remote', browser);
	await user.stop();

	const trusted = session(project, true);

	await trusted.start();
	expect(state_of(trusted, 'remote')).toBe('sign-in');
	await trusted.sign_in('remote', browser);
	expect(state_of(trusted, 'remote')).toBe('connected');
	await trusted.stop();

	// The user's server still connects with its own tokens.
	const again = session();

	await again.start();
	expect(state_of(again, 'remote')).toBe('connected');
	await again.stop();
	expect(stored_secrets(auth_path())).toHaveLength(4);
	await other.stop();
});

test('restart keeps a sign-in and connects with it', async () => {
	const s = session();

	await s.start();
	await s.sign_in('remote', browser);
	await s.restart();
	expect(state_of(s, 'remote')).toBe('connected');
	await s.stop();
});
