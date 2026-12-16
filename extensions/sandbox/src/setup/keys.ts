import { secure_auth_file } from '@svarness/model/auth-file';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

const keys_file_schema = v.object({
	keys: v.fallback(v.record(v.string(), v.string()), {}),
});

export type SandboxKeys = Readonly<Record<string, string>>;

export const sandbox_keys_path = (auth_path: string) =>
	join(dirname(auth_path), 'sandboxes.json');

function parse(json: string): Record<string, string> {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), keys_file_schema),
		json,
	);

	return parsed.success ? parsed.output.keys : {};
}

function read(path: string) {
	try {
		return parse(readFileSync(path, 'utf8'));
	} catch {
		return {};
	}
}

function write(path: string, keys: Record<string, string>) {
	secure_auth_file(path);
	writeFileSync(path, JSON.stringify({ keys }, null, '\t') + '\n', {
		mode: 0o600,
	});
}

export function read_sandbox_keys(path: string): SandboxKeys {
	if (!existsSync(path)) return {};
	secure_auth_file(path);

	return read(path);
}

export function save_sandbox_key(
	path: string,
	id: string,
	key: string,
) {
	write(path, { ...read_sandbox_keys(path), [id]: key });
}

export function forget_sandbox_key(path: string, id: string) {
	const keys = { ...read_sandbox_keys(path) };

	if (!(id in keys)) return false;
	delete keys[id];
	write(path, keys);

	return true;
}

export const stored_sandbox_keys = (auth_path: string): string[] =>
	Object.values(read(sandbox_keys_path(auth_path)));
