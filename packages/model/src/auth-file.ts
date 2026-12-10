import {
	chmodSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
	type Stats,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

export class AuthFileError extends Error {}

// $XDG_CONFIG_HOME/svarness/auth.json, or ~/.config/svarness/auth.json.
export function default_auth_path(
	env: Record<string, string | undefined> = process.env,
) {
	const base = env.XDG_CONFIG_HOME || join(homedir(), '.config');

	return join(base, 'svarness', 'auth.json');
}

function stat(path: string): Stats | undefined {
	try {
		return lstatSync(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT')
			return undefined;
		throw error;
	}
}

function check_owner(path: string, stats: Stats, what: string) {
	if (stats.isSymbolicLink())
		throw new AuthFileError(
			`Refusing to use ${path}: the credential ${what} is a symbolic link.`,
		);
	const uid = process.getuid?.();

	if (uid !== undefined && stats.uid !== uid)
		throw new AuthFileError(
			`Refusing to use ${path}: the credential ${what} belongs to another user.`,
		);
}

function fix_mode(path: string, stats: Stats, mode: number) {
	if (process.platform === 'win32') return;

	if ((stats.mode & 0o777) !== mode) chmodSync(path, mode);
}

// Directory 0700 and file 0600, owned by this user and not symlinks.
// Creates both when missing; fixes loose modes; refuses anything else.
export function secure_auth_file(path: string) {
	const dir = dirname(path);

	if (!stat(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
	const dir_stats = stat(dir)!;
	check_owner(dir, dir_stats, 'directory');

	if (!dir_stats.isDirectory())
		throw new AuthFileError(
			`Refusing to use ${dir}: not a directory.`,
		);
	fix_mode(dir, dir_stats, 0o700);
	let file = stat(path);

	if (!file) {
		writeFileSync(path, '{}', { mode: 0o600, flag: 'wx' });
		file = stat(path)!;
	}

	check_owner(path, file, 'file');

	if (!file.isFile())
		throw new AuthFileError(`Refusing to use ${path}: not a file.`);
	fix_mode(path, file, 0o600);
}

// What masking needs from pi's auth.json: provider -> { key } for an API
// key, { access, refresh } for a sign-in. Other fields are ignored.
const secret_fields = v.fallback(
	v.object({
		key: v.optional(v.string()),
		access: v.optional(v.string()),
		refresh: v.optional(v.string()),
	}),
	{},
);

const credentials_schema = v.pipe(
	v.string(),
	v.parseJson(),
	v.record(v.string(), secret_fields),
);

// The keys and tokens stored in the credential file, so the stored event
// log can mask them. A missing or unreadable file holds none.
export function stored_secrets(path: string): string[] {
	let json: string;

	try {
		json = readFileSync(path, 'utf8');
	} catch {
		return [];
	}

	const parsed = v.safeParse(credentials_schema, json);

	if (!parsed.success) return [];

	return Object.values(parsed.output).flatMap(
		({ key, access, refresh }) =>
			[key, access, refresh].filter((value) => value !== undefined),
	);
}
