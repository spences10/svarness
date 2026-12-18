import type { SandboxSettingsText } from '@svarness/domain/extension-sandbox';
import type { Settings } from './settings.svelte.ts';

// Managers predating registered settings still read the original fields.
export function legacy_sandbox_settings(
	settings: Pick<Settings, 'legacy_setting'>,
): SandboxSettingsText {
	return {
		providers: settings.legacy_setting('sandbox_providers') ?? '',
		images: settings.legacy_setting('sandbox_images') ?? '',
		size: settings.legacy_setting('sandbox_size') ?? 'default',
		network: settings.legacy_setting('sandbox_network') ?? 'open',
		sites: settings.legacy_setting('sandbox_sites') ?? '',
		limit: settings.legacy_setting('sandbox_limit') ?? 'off',
		life: settings.legacy_setting('sandbox_life') ?? 'provider',
		probe: settings.legacy_setting('sandbox_probe') ?? 'change',
	};
}
