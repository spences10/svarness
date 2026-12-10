import { built_in_tool_names } from '@svarness/model';
import { extension_commands } from '../extensions/commands.ts';
import type { TwinWay } from './parity.ts';

export type Choice = {
	id: string;
	label: string;
	description: string;
	// Changes the conversation or session, so it waits for the turn to end.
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
		web: only('picks commands from the composer'),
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
		web: only('the page follows the terminal theme'),
	},
	{
		id: 'check',
		label: '/check',
		description: 'Set the check run after edits; empty clears',
		web: only('the page shows the check, not sets it'),
	},
	{
		id: 'suggest',
		label: '/suggest',
		description:
			'Next-prompt suggestion: on, off, or empty to show it',
		web: only('no setting in the page'),
	},
	{
		id: 'tools',
		label: '/tools',
		description: 'Show workspace tools and limits',
		web: only('the page has no tools list'),
	},
	{
		id: 'history',
		label: '/history',
		description:
			'Resume a workspace session or read an agent transcript',
		changes: true,
		web: { route: '/api/history' },
	},
	{
		id: 'resume',
		label: '/resume',
		description: 'Same as /history',
		changes: true,
		web: only('the page cannot switch sessions'),
	},
	{
		id: 'new',
		label: '/new',
		description: 'Start a fresh workspace session',
		changes: true,
		web: only('the page cannot switch sessions'),
	},
	{
		id: 'name',
		label: '/name',
		description: 'Name this session; empty shows the current name',
		changes: true,
		web: only('the page shows the name, not sets it'),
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
		web: { action: 'undo' },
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
		web: only(
			'the page shows compactions; automatic ones run for both',
		),
	},
	{
		id: 'usage',
		label: '/usage',
		description: 'Show model and tool usage',
		web: { route: '/api/usage' },
	},
	{
		id: 'observability',
		label: '/observability',
		description: 'Show the tool and request log: 24h, 7d, 30d, all',
		web: { route: '/api/observability/overview' },
	},
	{
		id: 'skills',
		label: '/skills',
		description: 'List agent skills and which were loaded',
		web: only('the page has no skills list'),
	},
	{
		id: 'context',
		label: '/context',
		description:
			'Show what fills the context, and its AGENTS.md files',
		web: { route: '/api/context' },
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
		web: only('the page has no way to pin a source'),
	},
	{
		id: 'widgets',
		label: '/widgets',
		description: 'List live widgets',
		web: only('the page shows widgets, not a list'),
	},
	{
		id: 'pin',
		label: '/pin',
		description: 'Move a live widget from a reply to the pinned area',
		web: { action: 'pin' },
	},
	{
		id: 'unwatch',
		label: '/unwatch',
		description: 'Stop and unpin a widget by id (^X: the newest pin)',
		web: { action: 'unwatch' },
	},
	{
		id: 'agents',
		label: '/agents',
		description:
			'List the agents, or open one by name (↓ in the composer)',
		web: { action: 'agent_view' },
	},
	{
		id: 'web',
		label: '/web',
		description: 'Open this session in your browser',
		web: only('it starts the page'),
	},
	{
		id: 'codemode',
		label: '/codemode',
		description: 'Run read-only workspace JavaScript',
		web: only('the page has no code runner'),
	},
	{
		id: 'model',
		label: '/model',
		description: 'Choose the provider and model',
		web: only('the page cannot choose a model'),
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
		web: only('credentials stay in the terminal'),
	},
];

export const commands: readonly Choice[] = [
	...core_commands,
	...extension_commands,
];

// The command a slash text names, if any.
export const command_of = (text: string) =>
	commands.find((c) => c.label === text.trim().split(/\s/)[0]);

// Commands that need arguments: choosing one completes it instead.
export const takes_args = (id: string) =>
	[
		'codemode',
		'check',
		'watch',
		'pin',
		'unwatch',
		'name',
		'agents',
	].includes(id) ||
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
	'read · Read a file in the workspace.',
	'list · List entries in a workspace directory.',
	'codemode · Run bounded JavaScript with read/list. No shell, network or writes of its own; it can call the tools of connected MCP servers (docs/mcp.md).',
	"Example: /codemode return await tools.list({path:'.'})",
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
