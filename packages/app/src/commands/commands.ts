import { built_in_tool_names } from '@svarness/model';
import { slash_parts } from '@svarness/view';
import { extension_commands } from '../extensions/commands.ts';
import type { TwinWay } from './parity.ts';

export type Choice = {
	id: string;
	label: string;
	description: string;
	// Changes or reads the conversation as it stands, so it waits for the
	// turn to end.
	changes?: boolean;
	// Optional picker details, used by model_options.
	group?: string;
	hint?: string;
	marker?: string;
	legend?: string;
	search?: string;
};

// A command of the app itself. Extension commands are covered by their
// extension's `web` part instead. `web` says how the browser twin does it;
// parity.test.ts checks it against the page's actions and routes.
export type CoreCommand = Choice & { web: TwinWay };

const only = (terminal_only: string): TwinWay => ({ terminal_only });

export const core_commands: readonly CoreCommand[] = [
	{
		id: 'help',
		label: '/help',
		description: 'Browse commands',
		web: { action: 'command' },
	},
	{
		id: 'settings',
		label: '/settings',
		description: 'Theme, check, provider, model, approvals… (F2)',
		web: { action: 'set_approval' },
	},
	{
		id: 'theme',
		label: '/theme',
		description: 'Choose a color theme',
		web: { action: 'command' },
	},
	{
		id: 'check',
		label: '/check',
		description: 'Set the check run after edits; empty clears',
		web: { action: 'command' },
	},
	{
		id: 'suggest',
		label: '/suggest',
		description:
			'Next-prompt suggestion: on, off, or empty to show it',
		web: { action: 'command' },
	},
	{
		id: 'tools',
		label: '/tools',
		description: 'Show workspace tools and limits',
		web: { action: 'command' },
	},
	{
		id: 'history',
		label: '/history',
		description:
			'Resume a workspace session or read an agent transcript',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'resume',
		label: '/resume',
		description: 'Same as /history',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'new',
		label: '/new',
		description: 'Start a fresh workspace session',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'name',
		label: '/name',
		description: 'Name this session; empty shows the current name',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'reload',
		label: '/reload',
		description:
			'Build the app again in place, reopening this session',
		changes: true,
		web: only('the page cannot restart the terminal'),
	},
	{
		id: 'undo',
		label: '/undo',
		description: "Revert the last turn's file changes (^Z)",
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'rewind',
		label: '/rewind',
		description: 'Go back to an earlier turn, or branch (Esc Esc)',
		changes: true,
		web: only('the page has no rewind'),
	},
	{
		id: 'compact',
		label: '/compact',
		description:
			'Summarise older turns to free context; text after it is the focus',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'eval',
		label: '/eval',
		description:
			'Turn the latest turn that changed files into an eval case · save',
		changes: true,
		web: { action: 'command' },
	},
	{
		id: 'usage',
		label: '/usage',
		description: 'Show model and tool usage',
		web: { action: 'command' },
	},
	{
		id: 'observability',
		label: '/observability',
		description: 'Show the tool and request log: 24h, 7d, 30d, all',
		web: { action: 'command' },
	},
	{
		id: 'storage',
		label: '/storage',
		description:
			'Show the database file, its size and row counts; compact shrinks it',
		web: { action: 'command' },
	},
	{
		id: 'skills',
		label: '/skills',
		description: 'List agent skills and which were loaded',
		web: { action: 'command' },
	},
	{
		id: 'context',
		label: '/context',
		description:
			'Show what fills the context, and its AGENTS.md files',
		web: { action: 'command' },
	},
	{
		id: 'trust',
		label: '/trust',
		description:
			'Decide whether this folder may start its own MCP servers',
		web: only('the page answers the question it asks, not starts it'),
	},
	{
		id: 'watch',
		label: '/watch',
		description: 'Pin a live widget; Tab lists the sources',
		web: { action: 'command' },
	},
	{
		id: 'widgets',
		label: '/widgets',
		description: 'List live widgets',
		web: { action: 'command' },
	},
	{
		id: 'pin',
		label: '/pin',
		description: 'Move a live widget from a reply to the pinned area',
		web: { action: 'command' },
	},
	{
		id: 'unwatch',
		label: '/unwatch',
		description: 'Stop and unpin a widget by id (^X: the newest pin)',
		web: { action: 'command' },
	},
	{
		id: 'agents',
		label: '/agents',
		description: 'Browse agents, or open one by name',
		web: { action: 'agent_view' },
	},
	{
		id: 'web',
		label: '/web',
		description: 'Open this session in your browser',
		web: only('it starts the page'),
	},
	{
		id: 'model',
		label: '/model',
		description:
			'Choose a session model; /model default saves it for new sessions',
		web: { action: 'command' },
	},
	{
		id: 'login',
		label: '/login',
		description: 'Add an API key or sign in to a provider',
		changes: true,
		web: only('credentials stay in the terminal'),
	},
	{
		id: 'logout',
		label: '/logout',
		description: 'Remove stored provider credentials',
		changes: true,
		web: { action: 'command' },
	},
];

export const commands: readonly Choice[] = [
	...core_commands,
	...extension_commands,
];

export function parse_command(text: string) {
	const { label, args } = slash_parts(text);
	const command = commands.find((c) => c.label === label);

	return { text, label, name: label.slice(1), args, command };
}

// The command a slash text names, if any.
export const command_of = (text: string) =>
	parse_command(text).command;

// Commands that need arguments: choosing one completes it instead.
export const takes_args = (id: string) =>
	['check', 'watch', 'pin', 'unwatch', 'name', 'eval'].includes(id) ||
	extension_commands.some((c) => c.id === id && c.takes_args);

// Only navigation targets an open agent. All other commands, including
// extensions, belong to the coordinator.
export const targets_agent = (command?: Choice) =>
	command?.id === 'agents';

const navigation = core_commands.filter(targets_agent);

export function commands_now(
	idle: boolean,
	viewing = false,
): readonly Choice[] {
	if (viewing) return navigation;

	if (idle) return commands;

	return commands.map((c) =>
		c.changes
			? { ...c, description: c.description + ' · after the reply' }
			: c,
	);
}

export const tools_help = [
	`Tools the model can call: ${built_in_tool_names.join(', ')}. Extensions can add more.`,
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
	'You run inside svarness, a terminal coding harness with a browser twin. ' +
	'The user can type slash commands (' +
	list.map((c) => c.label).join(' ') +
	'), @ to mention workspace files, drag in image paths, and press F2 for settings. ' +
	'You can suggest them when they fit, for example /watch to pin something live or /web to open the browser.';
