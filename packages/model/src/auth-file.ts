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

const credentials_schema = v.record(v.string(), secret_fields);

// Masking reads without creating or fixing files. Each missing or
// unreadable file contributes no secrets, independently of the others.
function credential_text(path: string) {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		return '';
	}
}

function parse_credentials<Schema extends v.GenericSchema>(
	schema: Schema,
	json: string,
): v.InferOutput<Schema> | undefined {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), schema),
		json,
	);

	return parsed.success ? parsed.output : undefined;
}

export const talk_path = (auth_path: string) =>
	join(dirname(auth_path), 'talk.json');

const choice_schema = v.object({
	endpoint: v.optional(v.string()),
	model: v.optional(v.string()),
	key: v.optional(v.string()),
});

const talk_schema = v.object({
	enabled: v.fallback(v.boolean(), false),
	provider: v.fallback(v.optional(v.string()), undefined),
	providers: v.fallback(v.record(v.string(), choice_schema), {}),
});

export type TalkFile = v.InferOutput<typeof talk_schema>;

export function parse_talk_file(json: string): TalkFile {
	return (
		parse_credentials(talk_schema, json) ?? {
			enabled: false,
			providers: {},
		}
	);
}

export const sandbox_keys_path = (auth_path: string) =>
	join(dirname(auth_path), 'sandboxes.json');

const keys_file_schema = v.object({
	keys: v.fallback(v.record(v.string(), v.string()), {}),
});

export const sandbox_key_entries = (path: string) =>
	parse_credentials(keys_file_schema, credential_text(path))?.keys ??
	{};

export const mcp_auth_path = (auth_path: string) =>
	join(dirname(auth_path), 'mcp-auth.json');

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

export const read_sign_ins = (path: string) =>
	parse_credentials(sign_ins_schema, credential_text(path))
		?.servers ?? {};

// Read afresh for each event, including credentials rotated mid-session.
export function stored_secrets(path: string): string[] {
	const models = parse_credentials(
		credentials_schema,
		credential_text(path),
	);

	const talk = parse_talk_file(credential_text(talk_path(path)));
	const servers = read_sign_ins(mcp_auth_path(path));

	return [
		...Object.values(models ?? {}).flatMap(
			({ key, access, refresh }) => [key, access, refresh],
		),
		...Object.values(talk.providers).map(({ key }) => key),
		...Object.values(sandbox_key_entries(sandbox_keys_path(path))),
		...Object.values(servers).flatMap(({ tokens }) => [
			tokens?.access_token,
			tokens?.refresh_token,
		]),
	].filter((value) => value !== undefined);
}
