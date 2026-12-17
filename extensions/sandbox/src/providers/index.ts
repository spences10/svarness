import type { ExtensionApi, ProviderEntry } from 'svarness';
import { daytona } from './daytona/entry.ts';
import { docker_cloud } from './docker-cloud/entry.ts';

export type {
	NetworkKind,
	ProviderEntry,
	ProviderOptions,
	SandboxSize,
} from 'svarness';

export function builtin_providers(
	fetch_no_idle_timeout?: ExtensionApi['helpers']['fetch_no_idle_timeout'],
): readonly ProviderEntry[] {
	return [docker_cloud, daytona(fetch_no_idle_timeout)];
}

export const sandbox_providers = builtin_providers();

export const find_provider = (id: string) =>
	sandbox_providers.find((entry) => entry.id === id);
