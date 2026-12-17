import type { ProviderEntry } from '@svarness/domain/extension-sandbox';
import { daytona } from './daytona/entry.ts';
import { docker_cloud } from './docker-cloud/entry.ts';

export type {
	NetworkKind,
	ProviderEntry,
	ProviderOptions,
	SandboxSize,
} from '@svarness/domain/extension-sandbox';

export const sandbox_providers: readonly ProviderEntry[] = [
	docker_cloud,
	daytona,
];

export const find_provider = (id: string) =>
	sandbox_providers.find((entry) => entry.id === id);
