import type { ConversationOptions } from '@svarness/core';
import type { WidgetSource } from '@svarness/core';
import {
	create_command_runner,
	create_local_sources,
	run_check,
	type LocalSourceOptions,
} from '@svarness/local';
import type { Settings } from './settings.svelte';

export type LocalPorts = Required<
	Pick<ConversationOptions, 'checker' | 'shell'>
>;

// What the conversation runs on this machine: the check and the model's
// shell commands, both in the workspace and following the settings.
export function local_ports(
	cwd: string,
	settings: Pick<Settings, 'guardrails' | 'policy' | 'shell_lists'>,
): LocalPorts {
	return {
		checker: (argv, signal) => run_check(cwd, argv, signal),
		shell: create_command_runner({
			cwd,
			guardrails: () => settings.guardrails,
			policy: () => settings.policy(),
			allowlist: () => settings.shell_lists.allow,
			hidden_env: () => settings.shell_lists.hidden,
		}),
	};
}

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
