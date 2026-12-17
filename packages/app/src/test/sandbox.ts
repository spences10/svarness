import type { SandboxProvider } from '@svarness/domain/extension-sandbox';
import { existsSync } from 'node:fs';

const sandbox_package = new URL(
	'../../../../extensions/sandbox/',
	import.meta.url,
);

export const has_sandbox = existsSync(sandbox_package);

export const sandbox_module = (name: string) =>
	import(new URL(`src/${name}.ts`, sandbox_package).href);

export async function offline_provider(
	folder: string,
	transfer?: 'api' | 'shell',
): Promise<SandboxProvider> {
	const { create_offline_test_provider } = await sandbox_module(
		'testing/offline-provider',
	);

	return create_offline_test_provider({ folder, transfer });
}
