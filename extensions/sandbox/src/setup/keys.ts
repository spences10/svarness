import type { ExtensionPrivateFile } from '@svarness/domain/extension-api';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as v from 'valibot';

const keys_file_schema = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({ keys: v.record(v.string(), v.string()) }),
);

export type SandboxKeys = Readonly<Record<string, string>>;

export const sandbox_keys_path = (config_dir: string) =>
	join(config_dir, 'sandboxes.json');

export function read_sandbox_keys(
	file: ExtensionPrivateFile,
): SandboxKeys {
	if (!existsSync(file.path)) return {};
	const parsed = v.safeParse(keys_file_schema, file.read());

	return parsed.success ? parsed.output.keys : {};
}

function write(file: ExtensionPrivateFile, keys: SandboxKeys) {
	file.write(JSON.stringify({ keys }, null, '\t') + '\n');
}

export function save_sandbox_key(
	file: ExtensionPrivateFile,
	id: string,
	key: string,
) {
	write(file, { ...read_sandbox_keys(file), [id]: key });
}

export function forget_sandbox_key(
	file: ExtensionPrivateFile,
	id: string,
) {
	const keys = { ...read_sandbox_keys(file) };

	if (!(id in keys)) return false;
	delete keys[id];
	write(file, keys);

	return true;
}
