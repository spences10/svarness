import type { ExtensionSlashCommand } from '@svarness/domain/extension-api';
import type { ExtensionCommand } from './types.ts';

// The picker and docs use the same descriptions as public registrations.
export function command_info({
	id,
	description,
	takes_args,
	changes,
}: ExtensionCommand) {
	return { name: id, description, takes_args, changes };
}

export function listed_command({
	name,
	description,
	changes,
	takes_args,
}: Omit<ExtensionSlashCommand, 'run'>): ExtensionCommand {
	return {
		id: name,
		label: `/${name}`,
		description,
		changes,
		takes_args,
	};
}

export const agent_commands: readonly ExtensionCommand[] = [
	{
		id: 'agents',
		label: '/agents',
		description: 'Browse agents, or open one by name',
	},
];

export const workflow_commands: readonly ExtensionCommand[] = [
	{
		id: 'eval',
		label: '/eval',
		description:
			'Compare models and save eval cases · recommend, save, turns, help',
		changes: true,
		takes_args: true,
	},
];

export const mcp_commands: readonly ExtensionCommand[] = [
	{
		id: 'mcp',
		label: '/mcp',
		description:
			'MCP servers · list, reconnect, enable, disable, login, logout',
		takes_args: true,
	},
];

export const sandbox_commands: readonly ExtensionCommand[] = [
	{
		id: 'sandbox',
		label: '/sandbox',
		description:
			'Sandbox providers for agents · key, forget, clean, probe, status',
		takes_args: true,
	},
];

export const talk_commands: readonly ExtensionCommand[] = [
	{
		id: 'talk',
		label: '/talk',
		description:
			'Dictate (hold Space) · setup, on, off, forget, status',
	},
];

export const user_commands: readonly ExtensionCommand[] = [
	{
		id: 'extensions',
		label: '/extensions',
		description: 'Show extension switches, loaded files and failures',
	},
];

// Every command the extensions add, in the order the extensions are listed.
export const extension_commands: readonly ExtensionCommand[] = [
	...agent_commands,
	...mcp_commands,
	...sandbox_commands,
	...talk_commands,
	...workflow_commands,
	...user_commands,
];
