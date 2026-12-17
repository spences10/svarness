import {
	McpRefreshLockBusyError,
	type McpOAuthServerStore,
	type McpOAuthState,
} from '@earendil-works/pi-mcp/oauth';
import type { ExtensionPrivateFile } from 'svarness';
import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import * as v from 'valibot';
import { oauth_state_schema } from './oauth-state.ts';

const sign_in_schema = v.looseObject({
	serverUrl: v.string(),
	tokens: v.optional(
		v.looseObject({
			access_token: v.string(),
			refresh_token: v.optional(v.string()),
		}),
	),
});

const sign_ins_schema = v.object({
	servers: v.fallback(v.record(v.string(), sign_in_schema), {}),
});

type Entries = Record<
	string,
	McpOAuthState | v.InferOutput<typeof sign_in_schema>
>;

const key_of = (server: string, url: string) => `${server} ${url}`;

function stored_sign_ins(file: ExtensionPrivateFile): Entries {
	if (!existsSync(file.path)) return {};
	const json = file.read();

	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), sign_ins_schema),
		json,
	);

	return parsed.success ? parsed.output.servers : {};
}

function write_sign_ins(
	file: ExtensionPrivateFile,
	servers: Entries,
) {
	file.write(JSON.stringify({ servers }, null, '\t') + '\n');
}

const lock_wait_ms = 10_000;
const lock_stale_ms = 60_000;
const lock_poll_ms = 50;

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
	} catch {}

	return false;
}

async function with_lock<T>(
	file: ExtensionPrivateFile,
	fn: () => Promise<T>,
) {
	const lock = `${file.path}.lock`;
	const until = Date.now() + lock_wait_ms;

	file.read();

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

export function mcp_oauth_store(
	file: ExtensionPrivateFile,
	server: string,
	url: string,
): McpOAuthServerStore {
	const key = key_of(server, url);

	return {
		load() {
			const state = stored_sign_ins(file)[key];

			if (
				v.is(oauth_state_schema, state) &&
				new URL(state.serverUrl).href === URL.parse(url)?.href
			)
				return state;
		},
		save: (state) =>
			write_sign_ins(file, {
				...stored_sign_ins(file),
				[key]: state,
			}),
		withRefreshLock: (fn) => with_lock(file, fn),
	};
}

export function forget_mcp_sign_in(
	file: ExtensionPrivateFile,
	server: string,
	url: string,
) {
	const all = { ...stored_sign_ins(file) };
	const key = key_of(server, url);

	if (!(key in all)) return false;
	delete all[key];
	write_sign_ins(file, all);

	return true;
}
