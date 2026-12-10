import type {
	ConversationOptions,
	WidgetSource,
} from '@svarness/core';
import {
	create_command_ports,
	create_local_sources,
	type LocalSourceOptions,
} from '@svarness/local';
import type { Settings } from './settings/settings.svelte.ts';

export type LocalPorts = Required<
	Pick<ConversationOptions, 'checker' | 'shell'>
>;

// What the conversation runs on this machine: the check and the model's
// shell commands, both in the workspace and following the settings.
// Built by the same function as an agent's worktree ports.
export function local_ports(
	cwd: string,
	settings: Pick<Settings, 'hidden_env'>,
): LocalPorts {
	return create_command_ports(cwd, command_options(settings));
}

// The variables hidden from commands, read at each call; also what an
// agent's worktree is opened with.
export const command_options = (
	settings: Pick<Settings, 'hidden_env'>,
) => ({
	hidden_env: () => settings.hidden_env,
});

// The live sources a widget can watch in this workspace.
export const local_sources = (
	cwd: string,
	tools: Pick<LocalSourceOptions, 'read'>,
	settings: Pick<Settings, 'check_argv'>,
): WidgetSource[] =>
	create_local_sources({
		cwd,
		read: tools.read,
		check: () => settings.check_argv,
	});
