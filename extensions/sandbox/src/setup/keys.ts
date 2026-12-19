import type { ExtensionPrivateFile } from 'svarness';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as v from 'valibot';

const record = v.custom<Record<string, unknown>>(
	(value) =>
		value !== null &&
		typeof value === 'object' &&
		!Array.isArray(value),
);

const keys_file_schema = v.pipe(
	v.string(),
	v.parseJson(),
	record,
	v.looseObject({ keys: v.optional(record, () => ({})) }),
);

export type SandboxKeys = Readonly<Record<string, string>>;

export const sandbox_keys_path = (config_dir: string) =>
	join(config_dir, 'sandboxes.json');

export function read_sandbox_keys(
	file: ExtensionPrivateFile,
): SandboxKeys {
	if (!existsSync(file.path)) return {};
	const parsed = v.safeParse(keys_file_schema, file.read());
	if (!parsed.success) return {};

	return Object.fromEntries(
		Object.entries(parsed.output.keys).filter(
			(entry): entry is [string, string] =>
				typeof entry[1] === 'string',
		),
	);
}

function change_key(
	file: ExtensionPrivateFile,
	id: string,
	key?: string,
) {
	let changed = false;

	function change(text: string) {
		const parsed = v.safeParse(keys_file_schema, text);
		if (!parsed.success)
			throw new Error(`Cannot write ${file.path}.`);

		const data = parsed.output;
		if (key === undefined) {
			if (!Object.hasOwn(data.keys, id)) return text;
			delete data.keys[id];
		} else data.keys = { ...data.keys, [id]: key };

		changed = true;
		return JSON.stringify(data, null, '\t') + '\n';
	}

	if (file.update) file.update(change);
	else {
		const text = existsSync(file.path) ? file.read() : '{}';
		const next = change(text);
		if (next !== text) file.write(next);
	}

	return changed;
}

export function save_sandbox_key(
	file: ExtensionPrivateFile,
	id: string,
	key: string,
) {
	change_key(file, id, key);
}

export function forget_sandbox_key(
	file: ExtensionPrivateFile,
	id: string,
) {
	return existsSync(file.path) && change_key(file, id);
}
