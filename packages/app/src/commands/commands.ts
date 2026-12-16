import type { AgentInfo, PickerOption } from '@svarness/domain';
import { built_in_tool_names } from '@svarness/model';
import {
	extension_commands,
	listed_command,
} from '../extensions/commands.ts';
import type { ExtensionCommand } from '../extensions/types.ts';
import { skill_prefix } from './skill-command.ts';

export type Choice = PickerOption & {
	// Changes or reads the conversation as it stands, so it waits for the
	// turn to end.
	changes?: boolean;
};

const core_commands: readonly ExtensionCommand[] = [
	{
		id: 'help',
		label: '/help',
		description: 'Browse commands',
	},
	{
		id: 'settings',
		label: '/settings',
		description: 'Theme, provider, model, approvals… (F2)',
	},
	{
		id: 'theme',
		label: '/theme',
		description: 'Choose a color theme',
	},
	{
		id: 'suggest',
		label: '/suggest',
		description:
			'Next-prompt suggestion: on, off, or empty to show it',
	},
	{
		id: 'tools',
		label: '/tools',
		description: 'Show workspace tools and limits',
	},
	{
		id: 'history',
		label: '/history',
		description:
			'Resume a workspace session or read an agent transcript',
		changes: true,
	},
	{
		id: 'resume',
		label: '/resume',
		description: 'Same as /history',
		changes: true,
	},
	{
		id: 'new',
		label: '/new',
		description: 'Start a fresh workspace session',
		changes: true,
	},
	{
		id: 'fork',
		label: '/fork',
		description:
			'Copy this chat and switch to it. Optional: /fork name',
		changes: true,
	},
	{
		id: 'session',
		label: '/session',
		description: 'Show this session’s ID, name and workspace',
	},
	{
		id: 'name',
		label: '/name',
		takes_args: true,
		description: 'Name this session; empty shows the current name',
	},
	{
		id: 'reload',
		label: '/reload',
		description:
			'Build the app again in place, reopening this session',
		changes: true,
	},
	{
		id: 'undo',
		label: '/undo',
		description: "Revert the last turn's file changes (^Z)",
		changes: true,
	},
	{
		id: 'rewind',
		label: '/rewind',
		description: 'Go back to an earlier turn, or branch (Esc Esc)',
		changes: true,
	},
	{
		id: 'compact',
		label: '/compact',
		description:
			'Summarise older turns to free context; text after it is the focus',
		changes: true,
	},
	{
		id: 'usage',
		label: '/usage',
		description: 'Show model and tool usage',
	},
	{
		id: 'observability',
		label: '/observability',
		description:
			'Open the dashboard in your browser · tui for terminal trace · 24h, 7d, 30d, all for reports',
	},
	{
		id: 'storage',
		label: '/storage',
		description:
			'Show the database file, its size and row counts; compact shrinks it',
	},
	{
		id: 'skills',
		label: '/skills',
		description:
			'Browse reusable workflows and see which skills loaded',
	},
	{
		id: 'context',
		label: '/context',
		description:
			'Show what fills the context, and its AGENTS.md files',
	},
	{
		id: 'trust',
		label: '/trust',
		description:
			'Decide whether to load this folder’s extensions and MCP servers',
	},
	{
		id: 'watch',
		label: '/watch',
		takes_args: true,
		description: 'Pin a live widget; Tab lists the sources',
	},
	{
		id: 'widgets',
		label: '/widgets',
		description: 'List live widgets',
	},
	{
		id: 'pin',
		label: '/pin',
		takes_args: true,
		description: 'Move a live widget from a reply to the pinned area',
	},
	{
		id: 'unwatch',
		label: '/unwatch',
		takes_args: true,
		description: 'Stop and unpin a widget by id (^X: the newest pin)',
	},
	{
		id: 'model',
		label: '/model',
		description:
			'Choose a session model; /model default saves it for new sessions',
	},
	{
		id: 'login',
		label: '/login',
		description: 'Add an API key or sign in to a provider',
		changes: true,
	},
	{
		id: 'logout',
		label: '/logout',
		description: 'Remove stored provider credentials',
		changes: true,
	},
];

export const commands_with = (added: readonly ExtensionCommand[]) => [
	...core_commands,
	...added,
];

// Full bundled set for documentation, reserved names and the offline demo.
export const commands: readonly ExtensionCommand[] = commands_with(
	extension_commands,
);

const skill_options = { changes: true, takes_args: true };

// The same parse decides what waits and what runs. Resolve a skill against
// the live catalogue only at dispatch, including after editing a queued item.
export function command_of(
	text: string,
	list: readonly Choice[] = commands,
) {
	const [, id, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	if (id.startsWith(skill_prefix))
		return {
			id,
			args,
			skill: id.slice(skill_prefix.length),
			...skill_options,
		};

	const command = list.find((c) => c.id === id);

	return {
		id,
		args,
		changes: command?.changes,
		enabled: !id || !!command,
	};
}

// While a turn runs, commands that change the conversation say they wait.
export function commands_now(
	idle: boolean,
	list = commands,
	skills?: AgentInfo['skills'],
) {
	const entries = skills?.map(({ name, description }) =>
		listed_command({
			name: skill_prefix + name,
			description,
			...skill_options,
		}),
	);

	const options = entries?.length ? [...list, ...entries] : list;

	return idle
		? options
		: options.map((c) =>
				c.changes
					? {
							...c,
							description: c.description + ' · after the reply',
						}
					: c,
			);
}

export const tools_help = [
	`Tools the model can call: ${built_in_tool_names.join(', ')}. Extensions can add more.`,
	'read · Read a file in the workspace.',
	'list · List entries in a workspace directory.',
	'codemode · Run bounded JavaScript with read/list and tools exposed to scripts. No shell, network or writes of its own.',
	'edit_file / write_file / run_command · Change files or run shell commands. Each change is written and each command runs at once; /undo reverts the file changes of the last turn.',
].join('\n');

// A compact system-prompt note generated from the registry, so a new
// command shows up without editing prompt text.
export const capabilities_summary = (
	list: readonly Choice[] = commands,
) =>
	'You run inside svarness, a terminal coding harness. ' +
	'The user can type slash commands (' +
	list
		.flatMap((c) => (c.id.startsWith(skill_prefix) ? [] : [c.label]))
		.join(' ') +
	`), /${skill_prefix}name [request] to invoke a skill, @ to search workspace files and folders (Ctrl+G previews, Enter inserts a path only), drag in image paths, and press F2 for settings. ` +
	'In the composer ! and !! run immediately, even during a reply. ! shares output on the next turn; !! keeps it local. ' +
	'You can suggest them when they fit, for example /watch to pin something live or /observability to open the dashboard.';
