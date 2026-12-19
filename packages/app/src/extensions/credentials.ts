import type {
	HarnessApi,
	ExtensionPrivateFile,
	ExtensionSecrets,
} from '@svarness/domain/harness-api';
import { min_known_length } from '@svarness/local';
import {
	AuthFileError,
	read_private_text,
	secure_auth_file,
	update_private_file,
} from '@svarness/model/auth-file';
import {
	closeSync,
	fsyncSync,
	openSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import * as v from 'valibot';
import { secrets_exist } from './private-file-check.ts';

export function private_file(path: string): ExtensionPrivateFile {
	function access<T>(action: 'read' | 'write', run: () => T) {
		try {
			return run();
		} catch (error) {
			if (error instanceof AuthFileError) throw error;
			throw new Error(`Cannot ${action} ${path}.`);
		}
	}

	const update = (change: (text: string) => string) =>
		access('write', () => update_private_file(path, change));

	return {
		path,
		read: () =>
			access('read', () => {
				secure_auth_file(path);

				return read_private_text(path);
			}),
		write: (text) => update(() => text),
		update,
	};
}

const secret_owner = v.pipe(v.string(), v.check(isAbsolute));
const secret_name = v.pipe(v.string(), v.regex(/\S/));

const secret_value = v.pipe(
	v.string(),
	v.regex(/\S/),
	v.minLength(min_known_length),
);

type ReadSecrets = Parameters<HarnessApi['register_redactions']>[0];

export class ExtensionRedactions {
	readonly #readers = new Set<ReadSecrets>();

	register(read: ReadSecrets) {
		const entry = () => read();
		this.#readers.add(entry);

		return () => {
			this.#readers.delete(entry);
		};
	}

	clear() {
		this.#readers.clear();
	}

	values() {
		const secrets: string[] = [];
		const readers = [...this.#readers];

		for (const read of readers) {
			if (!this.#readers.has(read)) continue;

			try {
				const values = read();

				if (!Array.isArray(values)) {
					// A JS extension may return a rejecting promise by mistake.
					void Promise.resolve(values).catch(() => {});
					continue;
				}

				for (const value of values)
					if (v.is(secret_value, value)) secrets.push(value);
			} catch {
				// Reader errors may contain credentials.
			}
		}

		return secrets;
	}
}

const secret_entries = v.pipe(
	v.string(),
	v.parseJson(),
	v.check((input) => !Array.isArray(input)),
	v.strictObject({
		entries: v.optional(
			v.array(
				v.strictObject({
					file: secret_owner,
					name: secret_name,
					value: secret_value,
				}),
			),
			() => [],
		),
	}),
);

function extension_secret_path(auth_path: string) {
	const auth = resolve(auth_path);
	const path = join(dirname(auth), 'extension-secrets.json');

	if (
		[path, `${path}.tmp`].some(
			(p) => auth.toLowerCase() === p.toLowerCase(),
		)
	)
		throw new AuthFileError(
			'Extension secrets need a separate file.',
		);

	return path;
}

function read_extension_entries(path: string) {
	const json = read_private_text(path);
	const parsed = v.safeParse(secret_entries, json);

	if (!parsed.success)
		throw new AuthFileError('Invalid extension secrets file.');
	const { entries } = parsed.output;

	const keys = entries.map(({ file, name }) =>
		JSON.stringify([file, name]),
	);

	if (new Set(keys).size !== keys.length)
		throw new AuthFileError('Duplicate extension secret.');

	return entries;
}

function replace_secret(
	path: string,
	file: string,
	name: string,
	value?: string,
) {
	if (!secrets_exist(path) && value === undefined) return;
	secure_auth_file(path);
	const temp = `${path}.tmp`;
	const fd = openSync(temp, 'wx', 0o600);

	try {
		try {
			const entries = read_extension_entries(path).filter(
				(entry) => entry.file !== file || entry.name !== name,
			);

			if (value !== undefined) entries.push({ file, name, value });
			writeFileSync(fd, JSON.stringify({ entries }, null, 2) + '\n');
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}

		renameSync(temp, path);
	} catch (error) {
		unlinkSync(temp);
		throw error;
	}
}

export function extension_secrets(
	auth_path: string,
	file: string,
	signal: AbortSignal,
): ExtensionSecrets {
	function checked_path(name: string) {
		signal.throwIfAborted();

		if (!v.is(secret_owner, file) || !v.is(secret_name, name))
			throw new Error(
				'Expected an extension file and a nonblank secret name.',
			);

		return extension_secret_path(auth_path);
	}

	async function change(name: string, value?: string) {
		const path = checked_path(name);

		for (let attempt = 0; ; attempt++) {
			try {
				replace_secret(path, file, name, value);

				return;
			} catch (error) {
				if (
					!(error instanceof Error) ||
					!('code' in error) ||
					error.code !== 'EEXIST' ||
					attempt >= 50
				)
					throw error;
				await sleep(20, undefined, { signal });
				signal.throwIfAborted();
			}
		}
	}

	return {
		async get(name) {
			const path = checked_path(name);

			if (!secrets_exist(path)) return undefined;
			secure_auth_file(path);

			return read_extension_entries(path).find(
				(entry) => entry.file === file && entry.name === name,
			)?.value;
		},
		async set(name, value) {
			if (!v.is(secret_value, value))
				throw new Error(
					`Expected a nonblank secret of at least ${min_known_length} characters.`,
				);
			await change(name, value);
		},
		delete: (name) => change(name),
	};
}

export function stored_extension_secrets(
	auth_path: string,
): string[] {
	try {
		const path = extension_secret_path(auth_path);

		if (!secrets_exist(path)) return [];

		return read_extension_entries(path).map(({ value }) => value);
	} catch {
		return [];
	}
}
