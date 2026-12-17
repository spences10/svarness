import type { ExtensionSlashCommand } from '@svarness/domain/extension-api';
import { mcp_command_info } from '@svarness/mcp';
import { sandbox_command_info } from '@svarness/sandbox';
import { talk_command_info } from '@svarness/talk';
import type { ExtensionCommand } from './types.ts';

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

export const agent_commands = [
	listed_command({
		name: 'agents',
		description: 'Browse agents, or open one by name',
	}),
];

export const room_commands = [
	listed_command({
		name: 'room',
		description:
			'Open a room, invite agents or sessions, or send to @name or @all',
		takes_args: true,
	}),
];

export const workflow_commands = [
	listed_command({
		name: 'eval',
		description:
			'Compare models and save eval cases · recommend, save, turns, help',
		changes: true,
		takes_args: true,
	}),
];

export const mcp_commands = [listed_command(mcp_command_info)];

export const sandbox_commands = [
	listed_command(sandbox_command_info),
];

export const talk_commands = [listed_command(talk_command_info)];

export const user_commands = [
	listed_command({
		name: 'extensions',
		description: 'Show extension switches, loaded files and failures',
	}),
];

export const extension_commands: readonly ExtensionCommand[] = [
	...agent_commands,
	...room_commands,
	...mcp_commands,
	...sandbox_commands,
	...talk_commands,
	...workflow_commands,
	...user_commands,
];
