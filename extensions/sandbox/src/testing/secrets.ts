import type { ExtensionSecrets } from 'svarness';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vite-plus/test';
import { SandboxKeyStore } from '../setup/keys.ts';

export function test_secrets(
	initial: Record<string, string> = {},
): ExtensionSecrets & { values: Map<string, string> } {
	const values = new Map(Object.entries(initial));

	return {
		values,
		get: async (name) => values.get(name),
		set: async (name, value) => {
			values.set(name, value);
		},
		delete: async (name) => {
			values.delete(name);
		},
	};
}

export function test_config_dir() {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'sandbox-keys-'));
	onTestFinished(() => dir.remove());

	return dir.path;
}

export async function test_key_store(
	secrets: ExtensionSecrets,
	ids: readonly string[],
) {
	const store = new SandboxKeyStore(secrets);

	await store.load(ids);

	return store;
}
