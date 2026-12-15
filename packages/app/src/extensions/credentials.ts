import type { ExtensionSecrets } from '@svarness/domain/extension-api';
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

const secret_owner = v.pipe(v.string(), v.check(isAbsolute));
const secret_name = v.pipe(v.string(), v.regex(/\S/));

const secret_value = v.pipe(
	v.string(),
	v.regex(/\S/),
	v.minLength(min_known_length),
);

// Names are data, not paths or object properties. An empty object is
// the initial file created by secure_auth_file.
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

// Check before chmod, including hard links, and on read-only log scans.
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

	// Neither parse errors nor schema errors should quote stored values.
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

// The exclusive temporary file also serializes read-modify-write across
// processes. Readers (including the log redactor) see only complete files.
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

// Only the host supplies the absolute registration path. A context can
// outlive its turn or extension, so check its signal on every use.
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

// Host only. Masking never creates or changes credential files.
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
