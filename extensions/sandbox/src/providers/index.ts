import type { ExtensionApi, ProviderEntry } from 'svarness';
import { daytona } from './daytona/entry.ts';
import { docker_cloud } from './docker-cloud/entry.ts';

export function builtin_providers(
	fetch_no_idle_timeout?: ExtensionApi['helpers']['fetch_no_idle_timeout'],
): readonly ProviderEntry[] {
	return [docker_cloud, daytona(fetch_no_idle_timeout)];
}

export const sandbox_providers = builtin_providers();
