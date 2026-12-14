import {
	workflow_advice_name,
	workflow_tool_name,
	type PickerOption,
} from '@svarness/domain';
import { built_in_tool_names } from '@svarness/model';
import { extension_commands } from '../extensions/commands.ts';

export type Choice = PickerOption & {
	// Changes or reads the conversation as it stands, so it waits for the
	// turn to end.
	changes?: boolean;
};

export const commands: readonly Choice[] = [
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
		id: 'session',
		label: '/session',
		description: 'Show this session’s ID, name and workspace',
	},
	{
		id: 'name',
		label: '/name',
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
		id: 'eval',
		label: '/eval',
		description:
			'Compare models and save eval cases · recommend, save, turns, help',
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
			'Decide whether this folder may start its own MCP servers',
	},
	{
		id: 'watch',
		label: '/watch',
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
		description: 'Move a live widget from a reply to the pinned area',
	},
	{
		id: 'unwatch',
		label: '/unwatch',
		description: 'Stop and unpin a widget by id (^X: the newest pin)',
	},
	{
		id: 'agents',
		label: '/agents',
		description: 'Browse agents, or open one by name',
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
	...extension_commands,
];

// The command a slash text names, if any.
export const command_of = (text: string) =>
	commands.find((c) => c.label === text.trim().split(/\s/)[0]);

// Commands that need arguments: choosing one completes it instead.
export const takes_args = (id: string) =>
	['watch', 'pin', 'unwatch', 'name', 'eval'].includes(id) ||
	extension_commands.some((c) => c.id === id && c.takes_args);

// While a turn runs, commands that change the conversation say they wait.
export const commands_now = (idle: boolean): readonly Choice[] =>
	idle
		? commands
		: commands.map((c) =>
				c.changes
					? {
							...c,
							description: c.description + ' · after the reply',
						}
					: c,
			);

export const tools_help = [
	`Tools the model can call: ${built_in_tool_names.join(', ')}. Extensions can add more.`,
	`Live workflows · ${workflow_advice_name} reads existing results. ${workflow_tool_name} can inspect, capture, verify, preview or run a replay.`,
	'read · Read a file in the workspace.',
	'list · List entries in a workspace directory.',
	'codemode · Run bounded JavaScript with read/list. No shell, network or writes of its own; it can call the tools of connected MCP servers (docs/mcp.md).',
	'edit_file / write_file / run_command · Change files or run shell commands. Each change is written and each command runs at once; /undo reverts the file changes of the last turn.',
].join('\n');

// A compact system-prompt note generated from the registry, so a new
// command shows up without editing prompt text.
export const capabilities_summary = (
	list: readonly Choice[] = commands,
) =>
	'You run inside svarness, a terminal coding harness. ' +
	'The user can type slash commands (' +
	list.map((c) => c.label).join(' ') +
	'), @ to search workspace files and folders (Ctrl+G previews, Enter inserts a path only), drag in image paths, and press F2 for settings. ' +
	'You can suggest them when they fit, for example /watch to pin something live or /observability to open the dashboard.';
