import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import lockfile from 'proper-lockfile';
import * as v from 'valibot';
import {
	canonical_path,
	folder_chain,
	path_key,
} from './context-paths.ts';

export type SavedTrust = { path: string; trusted: boolean };

export type TrustStore = {
	saved(cwd: string): SavedTrust | undefined;
	save(path: string, trusted: boolean | null): void;
};

type TrustEntries = Map<string, boolean | null>;

const trust_value = v.nullable(v.boolean());

function trust_entries(file: string): TrustEntries {
	let data: unknown;

	try {
		data = JSON.parse(
			readFileSync(file, 'utf8').replace(/^\uFEFF/, ''),
		);
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
		)
			return new Map();

		const message =
			error instanceof Error ? error.message : String(error);

		throw new Error(
			`Failed to read trust store ${file}: ${message}`,
			{ cause: error },
		);
	}

	if (Array.isArray(data) || !v.is(v.object({}), data))
		throw new Error(
			`Invalid trust store ${file}: expected an object`,
		);

	const entries: TrustEntries = new Map();

	for (const [path, value] of Object.entries(data)) {
		if (!v.is(trust_value, value))
			throw new Error(
				`Invalid trust store ${file}: value for ${JSON.stringify(path)} must be true, false, or null`,
			);

		entries.set(path, value);
	}

	return entries;
}

function lock_trust(file: string) {
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });

	for (let attempt = 1; ; attempt++) {
		try {
			return lockfile.lockSync(file, { realpath: false });
		} catch (error) {
			if (
				!(error instanceof Error) ||
				!('code' in error) ||
				error.code !== 'ELOCKED' ||
				attempt === 10
			)
				throw error;
			Atomics.wait(
				new Int32Array(new SharedArrayBuffer(4)),
				0,
				0,
				20,
			);
		}
	}
}

export function open_trust_store(auth_path: string): TrustStore {
	const file = join(dirname(resolve(auth_path)), 'trust.json');

	function locked<T>(run: (entries: TrustEntries) => T): T {
		const release = lock_trust(file);

		try {
			return run(trust_entries(file));
		} finally {
			release();
		}
	}

	return {
		saved(cwd) {
			return locked((entries) => {
				const saved = new Map<string, SavedTrust>();

				for (const [path, trusted] of entries) {
					const key = path_key(path);

					if (trusted !== null && !saved.has(key))
						saved.set(key, { path, trusted });
				}

				for (const dir of folder_chain(canonical_path(cwd))) {
					const entry = saved.get(path_key(dir));

					if (entry) return entry;
				}
			});
		},
		save(path, trusted) {
			locked((entries) => {
				const folder = canonical_path(path);
				const key = path_key(folder);

				for (const old of entries.keys())
					if (path_key(old) === key) entries.delete(old);

				if (trusted !== null) entries.set(folder, trusted);
				const keys = [...entries.keys()].sort();

				const sorted = Object.fromEntries(
					keys.map((name) => [name, entries.get(name)]),
				);

				writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`, {
					mode: 0o600,
				});
			});
		},
	};
}

export type TrustDecision = { trusted?: boolean; from: string };

export type TrustInput = {
	cwd: string;
	store: TrustStore;
	override?: boolean;
	setting: string;
	on_error?: (message: string) => void;
};

export function decide_trust(input: TrustInput): TrustDecision {
	const { cwd, store, override, setting, on_error } = input;

	if (override !== undefined)
		return {
			trusted: override,
			from: override ? '--approve' : '--no-approve',
		};

	let saved: SavedTrust | undefined;

	try {
		saved = store.saved(cwd);
	} catch (error) {
		on_error?.(
			error instanceof Error ? error.message : String(error),
		);
	}

	if (saved)
		return {
			trusted: saved.trusted,
			from: `saved for ${saved.path}`,
		};

	if (setting === 'always')
		return { trusted: true, from: 'Project trust: Always (F2)' };

	if (setting === 'never')
		return { trusted: false, from: 'Project trust: Never (F2)' };

	return { from: 'not decided yet' };
}
