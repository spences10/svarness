import type {
	Conversation,
	RevertSummary,
	WidgetSourceInfo,
} from '@svarness/core';
import { tokens_text, money, seconds } from '@svarness/view';
import type { AppServices, ModelServices } from './services';
import type { Settings } from './settings.svelte';

export type Choice = {
	id: string;
	label: string;
	description: string;
};

export const commands: readonly Choice[] = [
	{ id: 'help', label: '/help', description: 'Browse commands' },
	{
		id: 'settings',
		label: '/settings',
		description: 'Theme, edit mode, check, provider, model… (F2)',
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
		id: 'watch',
		label: '/watch',
		description: 'Pin a live widget: file, git_status, check, usage',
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
		id: 'web',
		label: '/web',
		description: 'Open this session in your browser',
	},
	{
		id: 'codemode',
		label: '/codemode',
		description: 'Run read-only workspace JavaScript',
	},
	{
		id: 'model',
		label: '/model',
		description: 'Choose the provider and model',
	},
	{
		id: 'login',
		label: '/login',
		description: 'Add an API key or sign in to a provider',
	},
	{
		id: 'logout',
		label: '/logout',
		description: 'Remove stored provider credentials',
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

// `file greet.ts`, `file path="my file.ts"`, `usage scope=workspace`. A value
// with no key fills the first required argument that is still empty.
export function parse_watch(
	args: string,
	sources: readonly WidgetSourceInfo[],
) {
	const tokens =
		args.match(/(?:[\w-]+=)?(?:"(?:[^"\\]|\\.)*"|\S+)/g) ?? [];

	const [name, ...rest] = tokens;
	const source = sources.find((s) => s.name === name);

	if (!source)
		throw new Error(
			`Usage: /watch <source> [key=value …]. Sources: ${sources.map((s) => s.name).join(', ') || 'none'}.`,
		);
	const values: Record<string, string> = {};
	const positional: string[] = [];

	for (const token of rest) {
		const match = /^([\w-]+)=([\s\S]*)$/.exec(token);

		const [key, raw] = match
			? [match[1], match[2]]
			: [undefined, token];

		let value = raw;

		if (/^".*"$/s.test(raw))
			try {
				value = JSON.parse(raw);
			} catch {
				value = raw.slice(1, -1);
			}

		if (key) values[key] = value;
		else positional.push(value);
	}

	for (const value of positional) {
		const key = Object.entries(source.args).find(
			([k, spec]) => spec.required && !(k in values),
		)?.[0];

		if (!key)
			throw new Error(`${source.name} takes no more arguments.`);
		values[key] = value;
	}

	return { source: source.name, args: values };
}

// Where a widget shows: pinned, or inside a reply.
const widget_place = (w: { pinned: boolean; in_reply: boolean }) => {
	if (w.pinned) return ' · pinned';

	return w.in_reply ? ' · in a reply' : '';
};

export const widget_label = (w: {
	source: string;
	args: Readonly<Record<string, string>>;
}) =>
	[
		w.source,
		...Object.entries(w.args).map(
			([k, v]) =>
				`${k}=${/^[\w./:@-]+$/.test(v) ? v : JSON.stringify(v)}`,
		),
	].join(' ');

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
	const sessions = services?.list_sessions(query) ?? [];
	const current = services?.current_session();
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

// Providers for /settings, ready ones first: `OpenAI · OpenAI API key · ready`.
export async function provider_options(
	models: ModelServices,
): Promise<Choice[]> {
	const ready = new Map(
		(await models.configured()).map((c) => [c.provider, c]),
	);

	const option = (
		p: ReturnType<ModelServices['providers']>[number],
	) => {
		const found = ready.get(p.id);

		return {
			id: p.id,
			label: p.name,
			description: [
				p.methods.map((m) => m.label).join(' or ') ||
					'environment only',
				found &&
					(found.source === 'stored'
						? 'ready · stored'
						: `ready · ${found.source}`),
			]
				.filter(Boolean)
				.join(' · '),
		};
	};

	const all = models.providers();

	return [
		...all.filter((p) => ready.has(p.id)),
		...all.filter((p) => !ready.has(p.id)),
	].map(option);
}

// `provider/model` choices: one provider's models, or those of every
// provider that has credentials.
export async function model_options(
	models: ModelServices,
	provider?: string,
): Promise<Choice[]> {
	const providers = provider
		? [provider]
		: (await models.configured()).map((c) => c.provider);

	return providers.flatMap((p) =>
		models.models(p).map((m) => ({
			id: `${p}/${m.id}`,
			label: `${p}/${m.id}`,
			description: m.name + (m.thinking.length ? ' · thinking' : ''),
		})),
	);
}

// Sets provider and model from a `provider/model` choice id.
export function choose_model(settings: Settings, id: string) {
	const at = id.indexOf('/');
	settings.set('provider', id.slice(0, at));
	settings.set('model', id.slice(at + 1));

	return `Model · ${id}`;
}

const no_provider =
	'No provider is set up. /login adds an API key or sign-in, or set the provider’s API key environment variable, e.g. OPENAI_API_KEY.';

type Result =
	| {
			kind:
				| 'help'
				| 'theme'
				| 'settings'
				| 'rewind'
				| 'login'
				| 'done';
	  }
	| { kind: 'message'; text: string }
	| { kind: 'history'; options: Choice[] }
	| { kind: 'pick'; pick: 'model' | 'logout'; options: Choice[] };

export async function run_command(
	text: string,
	chat: Conversation,
	settings: Settings,
	services?: AppServices,
	models?: ModelServices,
): Promise<Result> {
	const need_models = () => {
		if (!models)
			throw new Error(
				'Model providers are unavailable in this mode.',
			);

		return models;
	};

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
		case 'model': {
			const options = await model_options(need_models());

			return options.length
				? { kind: 'pick', pick: 'model', options }
				: { kind: 'message', text: no_provider };
		}

		case 'login': {
			const m = need_models();

			if (m.auth_error) throw new Error(m.auth_error);

			return { kind: 'login' };
		}

		case 'logout': {
			const m = need_models();
			const stored = await m.stored();
			const id = args.trim();

			if (!id) {
				const options = stored.map((p) => ({
					id: p,
					label: m.provider_name(p),
					description: p,
				}));

				return options.length
					? { kind: 'pick', pick: 'logout', options }
					: {
							kind: 'message',
							text: 'No stored credentials. Environment keys are not stored here; unset them in your shell.',
						};
			}

			if (!stored.includes(id))
				throw new Error(`No stored credentials for ${id}.`);
			await m.logout(id);

			return {
				kind: 'message',
				text: `Removed the stored ${m.provider_name(id)} credentials from ${m.auth_path}.`,
			};
		}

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
			services.new_session();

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
						` · ${tokens_text(t.input_tokens, t.output_tokens)}` +
						(t.cost_usd ? ` · ${money(t.cost_usd)}` : '') +
						` · ${seconds(t.duration_ms)}` +
						(top ? `\n  Top tools · ${top}` : '')
					);
				},
			);

			return { kind: 'message', text: lines.join('\n') };
		}

		case 'watch': {
			const { source, args: values } = parse_watch(
				args,
				chat.sources,
			);

			const widget = chat.watch(source, values);

			return {
				kind: 'message',
				text: `Watching ${widget_label(widget)} · widget ${widget.id} · pinned · /unwatch ${widget.id} or × to stop`,
			};
		}

		case 'widgets':
			return {
				kind: 'message',
				text: chat.widgets.length
					? chat.widgets
							.map(
								(w) =>
									`${w.id} · ${widget_label(w)} · ${w.value.status}${widget_place(w)}`,
							)
							.join('\n')
					: 'No live widgets. /watch <source> starts one.',
			};
		case 'pin': {
			const id = Number(args.trim());

			if (!Number.isInteger(id) || id < 1)
				throw new Error('Usage: /pin <id>. /widgets lists them.');

			if (!chat.pin(id)) throw new Error(`No live widget ${id}.`);

			return { kind: 'message', text: `Pinned widget ${id}.` };
		}

		case 'unwatch': {
			// No id: the newest pinned widget, like the ^X key.
			const newest = chat.pinned.at(-1);

			const id =
				args.trim() === '' && newest
					? newest.id
					: Number(args.trim());

			if (!Number.isInteger(id) || id < 1)
				throw new Error('Usage: /unwatch <id>. /widgets lists them.');

			if (!chat.unwatch(id)) throw new Error(`No live widget ${id}.`);

			return { kind: 'message', text: `Stopped widget ${id}.` };
		}

		case 'web': {
			if (!services)
				throw new Error('The browser twin is unavailable.');
			const url = await services.web();
			const opened = await services.open_url(url);

			return {
				kind: 'message',
				text:
					(opened
						? `Opened the browser twin · ${url}`
						: `Browser twin · ${url}\nNo browser opener found: click or select the link to copy it.`) +
					'\nThe link carries a private token and stops working when you exit.',
			};
		}

		case 'codemode':
			if (!args) throw new Error('Usage: /codemode <JavaScript>');

			if (!services) throw new Error('Workspace tools unavailable.');

			return {
				kind: 'message',
				text: 'Codemode result · ' + (await services.run_code(args)),
			};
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
