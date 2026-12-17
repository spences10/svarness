import type {
	ExtensionApi,
	ExtensionPrivateFile,
	ExtensionSecrets,
} from '@svarness/domain/extension-api';
import { min_known_length } from '@svarness/local';
import {
	AuthFileError,
	secure_auth_file,
} from '@svarness/model/auth-file';
import {
	closeSync,
	constants,
	fsyncSync,
	lstatSync,
	openSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import * as v from 'valibot';

export function private_file(path: string): ExtensionPrivateFile {
	function access<T>(action: 'read' | 'write', run: () => T) {
		try {
			secure_auth_file(path);

			return run();
		} catch (error) {
			if (error instanceof AuthFileError) throw error;
			throw new Error(`Cannot ${action} ${path}.`);
		}
	}

	return {
		path,
		read: () => access('read', () => readFileSync(path, 'utf8')),
		write: (text) =>
			access('write', () =>
				writeFileSync(path, text, { mode: 0o600 }),
			),
	};
}

const secret_owner = v.pipe(v.string(), v.check(isAbsolute));
const secret_name = v.pipe(v.string(), v.regex(/\S/));

const secret_value = v.pipe(
	v.string(),
	v.regex(/\S/),
	v.minLength(min_known_length),
);

type ReadSecrets = Parameters<ExtensionApi['register_redactions']>[0];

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

function secrets_exist(path: string) {
	const dir = lstatSync(dirname(path), { throwIfNoEntry: false });
	const uid = process.getuid?.();

	if (!dir) return false;

	if (!dir.isDirectory() || (uid !== undefined && dir.uid !== uid))
		throw new AuthFileError('Unsafe extension secrets directory.');
	const file = lstatSync(path, { throwIfNoEntry: false });

	if (!file) return false;

	if (
		!file.isFile() ||
		file.nlink !== 1 ||
		(uid !== undefined && file.uid !== uid)
	)
		throw new AuthFileError('Unsafe extension secrets file.');

	return true;
}

function read_extension_entries(path: string) {
	const bytes = readFileSync(path, {
		flag: constants.O_RDONLY | constants.O_NOFOLLOW,
	});

	const json = new TextDecoder('utf-8', { fatal: true }).decode(
		bytes,
	);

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

// Existing keys must stay masked even when the extension is not installed.
const legacy_provider_keys = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({
		providers: v.record(
			v.string(),
			v.fallback(v.object({ key: v.optional(v.string()) }), {}),
		),
	}),
);

export function stored_speech_keys(auth_path: string): string[] {
	const path = join(dirname(auth_path), 'talk.json');

	try {
		const parsed = v.safeParse(
			legacy_provider_keys,
			readFileSync(path, 'utf8'),
		);

		if (!parsed.success) return [];

		return Object.values(parsed.output.providers).flatMap(({ key }) =>
			key ? [key] : [],
		);
	} catch {
		return [];
	}
}

const legacy_sandbox_keys = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({ keys: v.record(v.string(), v.string()) }),
);

export function stored_sandbox_keys(auth_path: string): string[] {
	const path = join(dirname(auth_path), 'sandboxes.json');

	try {
		const parsed = v.safeParse(
			legacy_sandbox_keys,
			readFileSync(path, 'utf8'),
		);

		return parsed.success ? Object.values(parsed.output.keys) : [];
	} catch {
		return [];
	}
}

const legacy_oauth_tokens = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({
		servers: v.record(
			v.string(),
			v.fallback(
				v.object({
					tokens: v.optional(
						v.object({
							access_token: v.optional(v.string()),
							refresh_token: v.optional(v.string()),
						}),
					),
				}),
				{},
			),
		),
	}),
);

export function stored_mcp_tokens(auth_path: string): string[] {
	try {
		const json = readFileSync(
			join(dirname(auth_path), 'mcp-auth.json'),
			'utf8',
		);

		const parsed = v.safeParse(legacy_oauth_tokens, json);

		if (!parsed.success) return [];

		return Object.values(parsed.output.servers).flatMap(
			({ tokens }) =>
				[tokens?.access_token, tokens?.refresh_token].filter(
					(token) => token !== undefined,
				),
		);
	} catch {
		return [];
	}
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
