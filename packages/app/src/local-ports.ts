import type { WidgetSource } from '@svarness/domain';
import {
	create_local_sources,
	type LocalSourceOptions,
} from '@svarness/local';
import type { Settings } from './settings/settings.svelte.ts';

export const command_options = (
	settings: Pick<Settings, 'hidden_env'>,
) => ({
	hidden_env: () => settings.hidden_env,
});

export const local_sources = (
	cwd: string,
	tools: { read_text: LocalSourceOptions['read'] },
): WidgetSource[] =>
	create_local_sources({ cwd, read: tools.read_text });
