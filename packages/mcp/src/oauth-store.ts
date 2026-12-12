// MCP sign-ins, in mcp-auth.json beside the model credentials (auth.json),
// as sandboxes.json is. Same rules: directory 0700, file 0600, owned by
// this user and not a symlink. One entry per server name and URL, so a
// project server that reuses a user server's name keeps its own sign-in;
// pi-mcp also ignores an entry saved for another URL.
import {
	read_sign_ins,
	secure_auth_file,
} from '@svarness/model/auth-file';
import {
	McpRefreshLockBusyError,
	type McpOAuthServerStore,
	type McpOAuthState,
} from '@earendil-works/pi-mcp/oauth';
import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

type Entries = Record<string, McpOAuthState>;

// The key of one sign-in. Server names have no spaces.
const key_of = (server: string, url: string) => `${server} ${url}`;

function stored_sign_ins(path: string): Entries {
	if (!existsSync(path)) return {};
	secure_auth_file(path);

	// SAFETY: entries are written by save() from pi-mcp's McpOAuthState;
	// the schema checks the fields svarness reads itself.
	return read_sign_ins(path) as Entries;
}

function write_sign_ins(path: string, servers: Entries) {
	secure_auth_file(path);
	writeFileSync(
		path,
		JSON.stringify({ servers }, null, '\t') + '\n',
		{
			mode: 0o600,
		},
	);
}

const lock_wait_ms = 10_000;
const lock_stale_ms = 60_000;
const lock_poll_ms = 50;

// True when it made the lock file. A lock older than lock_stale_ms was
// left by a process that died while refreshing and is taken over.
function take_lock(lock: string) {
	try {
		writeFileSync(lock, String(process.pid), {
			flag: 'wx',
			mode: 0o600,
		});

		return true;
	} catch (error) {
		if (
			!(error instanceof Error && 'code' in error) ||
			error.code !== 'EEXIST'
		)
			throw error;
	}

	try {
		if (Date.now() - statSync(lock).mtimeMs > lock_stale_ms)
			rmSync(lock, { force: true });
	} catch {
		// Removed by its owner meanwhile; the next try takes it.
	}

	return false;
}

// The refresh lock of every server: a lock file beside mcp-auth.json, so
// two svarness processes never refresh with the same refresh token.
async function with_lock<T>(path: string, fn: () => Promise<T>) {
	const lock = `${path}.lock`;
	const until = Date.now() + lock_wait_ms;

	secure_auth_file(path);

	while (!take_lock(lock)) {
		if (Date.now() > until) throw new McpRefreshLockBusyError();
		await sleep(lock_poll_ms);
	}

	try {
		return await fn();
	} finally {
		rmSync(lock, { force: true });
	}
}

// The state store of one server, for pi-mcp's sign-in and refreshes.
export function mcp_oauth_store(
	path: string,
	server: string,
	url: string,
): McpOAuthServerStore {
	const key = key_of(server, url);

	return {
		load: () => stored_sign_ins(path)[key],
		save: (state) =>
			write_sign_ins(path, {
				...stored_sign_ins(path),
				[key]: state,
			}),
		withRefreshLock: (fn) => with_lock(path, fn),
	};
}

// Removes the stored sign-in of `server` at `url`. False when there was
// none.
export function forget_mcp_sign_in(
	path: string,
	server: string,
	url: string,
) {
	const all = { ...stored_sign_ins(path) };
	const key = key_of(server, url);

	if (!(key in all)) return false;
	delete all[key];
	write_sign_ins(path, all);

	return true;
}
