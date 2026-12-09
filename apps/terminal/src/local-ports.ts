import type { ConversationOptions } from '@svarness/core';
import type { WidgetSource } from '@svarness/core';
import {
	create_command_ports,
	create_local_sources,
	type LocalSourceOptions,
} from '@svarness/local';
import type { Settings } from './settings.svelte.ts';

export type LocalPorts = Required<
	Pick<ConversationOptions, 'checker' | 'shell'>
>;

// What the conversation runs on this machine: the check and the model's
// shell commands, both in the workspace and following the settings.
// Built by the same function as an agent's worktree ports.
export function local_ports(
	cwd: string,
	settings: Pick<Settings, 'guardrails' | 'policy' | 'shell_lists'>,
): LocalPorts {
	return create_command_ports(cwd, command_options(settings));
}

// The guardrails, rules and shell lists commands follow, read at each
// call; also what an agent's worktree is opened with.
export const command_options = (
	settings: Pick<Settings, 'guardrails' | 'policy' | 'shell_lists'>,
) => ({
	guardrails: () => settings.guardrails,
	policy: () => settings.policy(),
	allowlist: () => settings.shell_lists.allow,
	hidden_env: () => settings.shell_lists.hidden,
});

// The live sources a widget can watch in this workspace.
export const local_sources = (
	cwd: string,
	tools: Pick<LocalSourceOptions, 'read' | 'denied'>,
	settings: Pick<Settings, 'check_argv'>,
): WidgetSource[] =>
	create_local_sources({
		cwd,
		read: tools.read,
		denied: tools.denied,
		check: () => settings.check_argv,
	});
