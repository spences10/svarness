import type { ConversationOptions } from '@svarness/core';
import type { WidgetSource } from '@svarness/domain';
import {
	create_command_ports,
	create_local_sources,
	type LocalSourceOptions,
} from '@svarness/local';
import type { Settings } from './settings/settings.svelte.ts';

export type LocalPorts = Required<Pick<ConversationOptions, 'shell'>>;

export function local_ports(
	cwd: string,
	settings: Pick<Settings, 'hidden_env'>,
): LocalPorts {
	return create_command_ports(cwd, command_options(settings));
}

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
