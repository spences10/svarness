import type { Conversation, RevertSummary } from '@svarness/core';
import { built_in_tool_names } from '@svarness/model';
import type { AgentNav } from './agent/nav.svelte';
import { context_text, skills_text } from './agent/commands';
import { agents_command } from './agent/slash';
import {
	extension_commands,
	type MountedExtensions,
	type RunResult,
} from './extensions';
import {
	login_command,
	logout_command,
	model_command,
} from './provider-commands';
import type { AppServices, ModelServices } from './services';
import {
	compact_command,
	history_command,
	name_command,
	new_session_command,
	undo_command,
	web_command,
} from './session-commands';
import {
	check_command,
	mode_command,
	suggest_command,
} from './setting-commands';
import type { Action } from '@svarness/web/wire';
import type { Settings } from './settings.svelte';
import { guardrails_text } from './guardrails-text';
import { trust_command } from './trust';
import { observability_text } from './observability-command';
import { usage_text } from './usage-text';
import {
	pin_command,
	unwatch_command,
	watch_command,
	widgets_command,
} from './widget-commands';

export { widget_label } from './widget-commands';

export { history_options } from './history-options';

export { choose_model, provider_options } from './model-choices';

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

// How the browser twin does a core command: a web action
// (apps/web/src/wire.ts), a page route, or a reason it does not.
export type TwinWay =
	| { action: Action['action'] }
	| { route: string }
	| { terminal_only: string };

// A command of the app itself. Extension commands are covered by their
// extension's `web` part instead.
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
		description: 'Theme, edit mode, check, provider, model… (F2)',
		web: only('settings live in the terminal'),
	},
	{
		id: 'theme',
		label: '/theme',
		description: 'Choose a color theme',
		web: only('the page follows the terminal theme'),
	},
	{
		id: 'mode',
		label: '/mode',
		description: 'Toggle auto-apply / ask before each edit (⇧Tab)',
		web: { action: 'toggle_mode' },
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
		id: 'guardrails',
		label: '/guardrails',
		description:
			'Show the guardrails policy and where each entry is from',
		web: only('the page has no guardrails view'),
	},
	{
		id: 'history',
		label: '/history',
		description: 'Resume a workspace session',
		changes: true,
		web: only('the page cannot switch sessions'),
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
	'edit_file / write_file / run_command · Change files or run shell commands. The edit mode (⇧Tab), the guardrails policy (/guardrails) and Shell review (F2) decide which are reviewed first.',
	'Names on the secrets denylist (/guardrails) are not read, listed or written by the file tools. See docs/guardrails.md.',
	'Coding rules (/guardrails) stop a matching command or change before it runs and tell the model why. See docs/rules.md.',
	'While Mask secrets (F2) is on, likely secrets in tool output reach the model as [REDACTED:…] markers. See docs/guardrails.md.',
].join('\n');

// "Reverted 2 changes · 1 skipped: greet.ts changed since"
export function revert_text({
	reverted,
	stale,
	failed,
}: RevertSummary) {
	const plural = (n: number) => `${n} change${n === 1 ? '' : 's'}`;

	return [
		reverted || (!stale.length && !failed.length)
			? `Reverted ${plural(reverted)}`
			: 'Nothing reverted',
		stale.length &&
			`${stale.length} skipped: ${[...new Set(stale)].join(', ')} changed since`,
		failed.length &&
			`${failed.length} failed: ${[...new Set(failed)].join(', ')}`,
	]
		.filter(Boolean)
		.join(' · ');
}

const app_panels = [
	'help',
	'theme',
	'settings',
	'rewind',
	'login',
] as const;

type Result =
	| { kind: (typeof app_panels)[number] }
	| RunResult
	| { kind: 'message'; text: string }
	| { kind: 'history'; options: Choice[] }
	| { kind: 'pick'; pick: 'model' | 'logout'; options: Choice[] };

const message = (text: string) =>
	({ kind: 'message', text }) as const;

// A result that opens one of the app's own panels.
export const opens_panel = (
	result: Result,
): result is { kind: (typeof app_panels)[number] } =>
	app_panels.some((kind) => kind === result.kind);

// The services a command needs, or an error naming what is missing.
function needed(services: AppServices | undefined, what: string) {
	if (!services) throw new Error(`${what} unavailable.`);

	return services;
}

// /codemode: the result of read-only workspace JavaScript.
async function codemode_text(args: string, services?: AppServices) {
	if (!args) throw new Error('Usage: /codemode <JavaScript>');
	const tools = needed(services, 'Workspace tools');

	return 'Codemode result · ' + (await tools.run_code(args));
}

export async function run_command(
	text: string,
	chat: Conversation,
	settings: Settings,
	services?: AppServices,
	models?: ModelServices,
	// What the app mounts beside the core: extensions, and the agents panel.
	parts: { extensions?: MountedExtensions; agents?: AgentNav } = {},
): Promise<Result> {
	const [, name, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	const own = parts.extensions?.run(name, args);

	if (own) return own;

	switch (name) {
		case '':
		case 'help':
			return { kind: 'help' };
		case 'theme':
			return { kind: 'theme' };
		case 'settings':
			return { kind: 'settings' };
		case 'model':
			return model_command(models);
		case 'login':
			return login_command(models);
		case 'logout':
			return logout_command(args, models);

		case 'mode':
			return mode_command(chat);
		case 'check':
			return check_command(args, chat, settings);
		case 'suggest':
			return suggest_command(args, settings);

		case 'tools':
			return { kind: 'message', text: tools_help };
		case 'guardrails':
			return message(guardrails_text(settings.policy()));
		case 'history':
		case 'resume':
			return history_command(services);
		case 'new':
			return new_session_command(services);
		case 'name':
			return name_command(args, services);

		case 'undo':
			return undo_command(chat);
		case 'compact':
			return compact_command(args, chat);

		case 'rewind':
			return chat.turns.length
				? { kind: 'rewind' }
				: { kind: 'message', text: 'Nothing to rewind to yet.' };
		case 'usage':
			return message(usage_text(needed(services, 'Usage history')));
		case 'observability':
			return message(
				observability_text(needed(services, 'Observability'), args),
			);
		case 'skills':
			return message(
				skills_text(services?.agent_info?.(), chat.messages),
			);
		case 'context':
			return message(
				context_text(services, settings.project_context === 'on'),
			);
		case 'trust':
			return message(trust_command(services?.trust));

		case 'watch':
			return watch_command(args, chat);

		case 'widgets':
			return widgets_command(chat);
		case 'pin':
			return pin_command(args, chat);

		case 'unwatch':
			return unwatch_command(args, chat);

		case 'agents':
			return agents_command(args, parts.agents);

		case 'web':
			return web_command(services);

		case 'codemode':
			return message(await codemode_text(args, services));
		default:
			throw new Error(
				`Unknown command /${name}. Type /help to browse.`,
			);
	}
}

// A compact system-prompt note generated from the registry, so a new
// command shows up without editing prompt text.
export const capabilities_summary = (
	list: readonly Choice[] = commands,
) =>
	'You run inside svarness, a terminal coding harness with a browser twin. ' +
	'The user can type slash commands (' +
	list.map((c) => c.label).join(' ') +
	'), @ to mention workspace files, drag in image paths, press Shift+Tab to switch between auto and ask edit modes, and press F2 for settings. ' +
	'You can suggest them when they fit, for example /watch to pin something live or /web to open the browser.';
