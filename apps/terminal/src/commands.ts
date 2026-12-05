import type { Conversation, RevertSummary } from '@sth/core';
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
		id: 'undo',
		label: '/undo',
		description: "Revert the last turn's file changes (^Z)",
	},
	{
		id: 'rewind',
		label: '/rewind',
		description: 'Go back to an earlier turn, or branch (Esc Esc)',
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

// Branches sit under their parent as `↳ title (from turn N)`; the session
// you are in is marked.
export function history_options(
	services?: AppServices,
	query?: string,
): Choice[] {
	const sessions = services?.listSessions(query) ?? [];
	const current = services?.currentSession();
	const ids = new Set(sessions.map((s) => s.id));
	const children = Map.groupBy(
		sessions.filter((s) => s.parent_id && ids.has(s.parent_id)),
		(s) => s.parent_id,
	);
	const option = (
		{
			id,
			title,
			updated,
			parent_id,
			parent_turn,
		}: (typeof sessions)[number],
		nested: boolean,
	): Choice => ({
		id,
		label:
			(nested ? '↳ ' : '') +
			(title || 'Untitled session') +
			(parent_id && parent_turn !== null
				? ` (from turn ${parent_turn + 1})`
				: ''),
		description:
			new Date(updated).toLocaleString() +
			(id === current ? ' · current' : ''),
	});
	const out: Choice[] = [];
	const add = (
		session: (typeof sessions)[number],
		nested: boolean,
	) => {
		out.push(option(session, nested));
		for (const child of children.get(session.id) ?? [])
			add(child, true);
	};
	for (const session of sessions)
		if (!(session.parent_id && ids.has(session.parent_id)))
			add(session, false);
	return out;
}

type Result =
	| { kind: 'help' | 'theme' | 'settings' | 'rewind' | 'done' }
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
		case 'undo': {
			const summary = await chat.undo();
			return {
				kind: 'message',
				text:
					summary.reverted ||
					summary.stale.length ||
					summary.failed.length
						? revert_text(summary)
						: 'Nothing to undo.',
			};
		}
		case 'rewind':
			return chat.turns.length
				? { kind: 'rewind' }
				: { kind: 'message', text: 'Nothing to rewind to yet.' };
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
