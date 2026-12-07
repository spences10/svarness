import type { ConversationOptions } from '@svarness/core';
import { create_command_runner, run_check } from '@svarness/local';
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
