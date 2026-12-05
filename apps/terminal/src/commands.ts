import type { Conversation } from '@sth/core';
import type { AppServices } from './services';
import type { Settings } from './settings.svelte';

export type Choice = {
	id: string;
	label: string;
	description: string;
};
// 1234 -> 1.2k, 85 -> 85.
export const compact = (n: number) =>
	n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
export const money = (usd: number) =>
	`$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
export const commands: readonly Choice[] = [
	{ id: 'help', label: '/help', description: 'Browse commands' },
	{
		id: 'settings',
		label: '/settings',
		description: 'Theme, edit mode, check, model… (F2)',
	},
	{
		id: 'theme',
		label: '/theme',
		description: 'Choose a color theme',
	},
	{
		id: 'mode',
		label: '/mode',
		description: 'Toggle auto-apply / ask before each edit (⇧Tab)',
	},
	{
		id: 'check',
		label: '/check',
		description: 'Set the check run after edits; empty clears',
	},
	{
		id: 'tools',
		label: '/tools',
		description: 'Show workspace tools and limits',
	},
	{
		id: 'history',
		label: '/history',
		description: 'Resume a workspace session',
	},
	{
		id: 'new',
		label: '/new',
		description: 'Start a fresh workspace session',
	},
	{
		id: 'usage',
		label: '/usage',
		description: 'Show model and tool usage',
	},
	{
		id: 'codemode',
		label: '/codemode',
		description: 'Run read-only workspace JavaScript',
	},
];
export const tools_help = [
	'read · Read a file in the workspace.',
	'list · List entries in a workspace directory.',
	'codemode · Run bounded JavaScript with read/list. No shell, network or writes.',
	"Example: /codemode return await tools.list({path:'.'})",
	'edit_file / write_file · Change or create workspace files. Auto mode applies them; ask mode (⇧Tab) reviews each first.',
	'Private files (.env, keys, .git, …) can never be read or written.',
].join('\n');

export function history_options(
	services?: AppServices,
	query?: string,
): Choice[] {
	return (services?.listSessions(query) ?? []).map(
		({ id, title, updated }) => ({
			id,
			label: title || 'Untitled session',
			description: new Date(updated).toLocaleString(),
		}),
	);
}

type Result =
	| { kind: 'help' | 'theme' | 'settings' | 'done' }
	| { kind: 'message'; text: string }
	| { kind: 'history'; options: Choice[] };
export async function run_command(
	text: string,
	chat: Conversation,
	settings: Settings,
	services?: AppServices,
): Promise<Result> {
	const [, name, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;
	switch (name) {
		case '':
		case 'help':
			return { kind: 'help' };
		case 'theme':
			return { kind: 'theme' };
		case 'settings':
			return { kind: 'settings' };
		case 'mode':
			chat.toggle_mode();
			return {
				kind: 'message',
				text:
					chat.mode === 'auto'
						? 'Auto mode · edits apply immediately.'
						: 'Ask mode · each edit waits for your review.',
			};
		case 'check':
			if (!chat.can_check) throw new Error('Checks are unavailable.');
			settings.set('check', args.trim());
			return {
				kind: 'message',
				text: settings.check_argv
					? 'Check after edits · ' + settings.check
					: 'Check cleared.',
			};
		case 'tools':
			return { kind: 'message', text: tools_help };
		case 'history': {
			const options = history_options(services);
			return options.length
				? { kind: 'history', options }
				: {
						kind: 'message',
						text: 'No saved sessions in this workspace.',
					};
		}
		case 'new':
			if (!services) throw new Error('Session storage unavailable.');
			services.newSession();
			return {
				kind: 'message',
				text: 'Started a new workspace session.',
			};
		case 'usage': {
			if (!services) throw new Error('Usage history unavailable.');
			const lines = (['session', 'workspace'] as const).map(
				(scope) => {
					const { totals: t, tools } = services.usage(scope);
					const top = tools
						.map(
							(x) =>
								`${x.name} x${x.calls}${x.errors ? ` (${x.errors} failed)` : ''} ${x.avg_ms}ms`,
						)
						.join(', ');
					return (
						`${scope === 'session' ? 'This session' : 'This workspace'} · ` +
						`${t.turns} turns · ${t.requests} requests · ${t.tools} tool calls` +
						(t.tool_errors ? ` (${t.tool_errors} failed)` : '') +
						` · ${compact(t.input_tokens)} in / ${compact(t.output_tokens)} out` +
						(t.cost_usd ? ` · ${money(t.cost_usd)}` : '') +
						` · ${(t.duration_ms / 1000).toFixed(1)}s` +
						(top ? `\n  Top tools · ${top}` : '')
					);
				},
			);
			return { kind: 'message', text: lines.join('\n') };
		}
		case 'codemode':
			if (!args) throw new Error('Usage: /codemode <JavaScript>');
			if (!services) throw new Error('Workspace tools unavailable.');
			return {
				kind: 'message',
				text: 'Codemode result · ' + (await services.runCode(args)),
			};
		default:
			throw new Error(
				`Unknown command /${name}. Type /help to browse.`,
			);
	}
}
