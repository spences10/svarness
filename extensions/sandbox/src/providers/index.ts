import type { HarnessApi } from 'svarness';
import type { ProviderEntry } from '../contracts.ts';
import { daytona } from './daytona/entry.ts';
import { docker_cloud } from './docker-cloud/entry.ts';

export function builtin_providers(
	fetch_no_idle_timeout?: HarnessApi['helpers']['fetch_no_idle_timeout'],
): readonly ProviderEntry[] {
	return [docker_cloud, daytona(fetch_no_idle_timeout)];
}

export const sandbox_providers = builtin_providers();
