// Sandbox providers' keys go only into the provider's own API requests,
// never into a sandbox.
import {
	sandbox_key_entries,
	secure_auth_file,
} from '@svarness/model/auth-file';
import { existsSync, writeFileSync } from 'node:fs';

/** Provider id to key. */
export type SandboxKeys = Readonly<Record<string, string>>;

function write(path: string, keys: Record<string, string>) {
	secure_auth_file(path);
	writeFileSync(path, JSON.stringify({ keys }, null, '\t') + '\n', {
		mode: 0o600,
	});
}

/**
 * The stored keys. A missing or unreadable file holds none; a file
 * that fails the credential-file checks throws.
 */
export function read_sandbox_keys(path: string): SandboxKeys {
	if (!existsSync(path)) return {};
	secure_auth_file(path);

	return sandbox_key_entries(path);
}

export function save_sandbox_key(
	path: string,
	id: string,
	key: string,
) {
	write(path, { ...read_sandbox_keys(path), [id]: key });
}

/** False when no key was stored for `id`. */
export function forget_sandbox_key(path: string, id: string) {
	const keys = { ...read_sandbox_keys(path) };

	if (!(id in keys)) return false;
	delete keys[id];
	write(path, keys);

	return true;
}
