import type { Conversation } from '@svarness/core';
import { notice_parts, type NoticePart } from '@svarness/view';
import { choose_model, model_options } from '../model-choices.ts';
import { pick_titles } from '../pick-panel/pick-titles.ts';
import type { AppServices, ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import {
	command_of,
	commands_now,
	core_commands,
	takes_args,
	targets_agent,
	type Choice,
} from './commands.ts';
import { logout_command } from './provider-commands.ts';
import { run_command } from './run.ts';

// A command the browser page may run. The page's own type of it is
// WireCommand in apps/web/src/wire/index.ts; this package never imports the
// page, so the shapes are kept equal by the types the terminal passes between
// them.
export type PageCommand = {
	id: string;
	label: string;
	description: string;
	// Takes arguments, so choosing it completes it instead of running it.
	args: boolean;
};

// A row of a list the page picks from; WireChoice in the page's wire types.
export type PageChoice = Pick<
	Choice,
	| 'id'
	| 'label'
	| 'description'
	| 'group'
	| 'hint'
	| 'marker'
	| 'legend'
	| 'search'
>;

// What running a command gave the page.
export type PageOutcome =
	| { kind: 'message'; notice: NoticePart[][] }
	// It changes the conversation and a reply is running: it runs after.
	| { kind: 'queued' }
	// It ran and has nothing to show.
	| { kind: 'done' }
	// A list to choose from. `history` is resumed by the page's resume
	// action; every other pick goes back through apply_page_pick.
	| {
			kind: 'pick';
			pick: keyof typeof pick_titles;
			title: string;
			options: PageChoice[];
	  };

// What the commands need of the app that runs them: the same objects the
// terminal passes to run_command.
export type PageCommandDeps = {
	chat: Conversation;
	settings: Settings;
	services?: AppServices;
	models?: ModelServices;
};

// Commands that open a list when typed bare: listing is no change, so it
// is not queued behind a reply; applying the choice is.
const lists = new Set([
	'model',
	'logout',
	'history',
	'resume',
	'theme',
]);

const ids = new Set(
	core_commands
		.filter((c) => 'action' in c.web && c.web.action === 'command')
		.map((c) => c.id),
);

// The commands the page may run now, in the order of the terminal's list.
// Extension commands are not in it: they run against the parts the terminal
// mounts, which the page does not reach.
export function page_commands(
	chat: Pick<Conversation, 'phase'>,
	viewing = false,
) {
	return commands_now(chat.phase === 'idle', viewing)
		.filter((c) => ids.has(c.id) || targets_agent(c))
		.map((c): PageCommand => ({
			id: c.id,
			label: c.label,
			description: c.description,
			args: takes_args(c.id),
		}));
}

// Why the page may not run this line: it names no command, or one only the
// terminal has.
export function page_refusal(text: string) {
	const label = text.trim().split(/\s/)[0];

	return command_of(text)
		? `${label} runs in the terminal, not in the page.`
		: `Unknown command ${label}. Type /help to browse.`;
}

// Runs a slash command for the page as the terminal runs it, minus what only
// the terminal has: panels and pickers. A refusal or a failure throws, with
// the sentence to show.
export async function run_page_command(
	text: string,
	deps: PageCommandDeps,
): Promise<PageOutcome> {
	const { chat, settings, services, models } = deps;
	const command = command_of(text);

	if (!command || !ids.has(command.id))
		throw new Error(page_refusal(text));

	const [, , args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	const lists_only = lists.has(command.id) && !args.trim();

	// It would change the conversation under the turn: run it after.
	if (chat.phase !== 'idle' && command.changes && !lists_only) {
		chat.enqueue(text, [], 'command');

		return { kind: 'queued' };
	}

	const result = await run_command(
		text,
		chat,
		settings,
		services,
		models,
	);

	if (result.kind === 'message')
		return { kind: 'message', notice: notice_parts(result.text) };

	if (result.kind === 'done') {
		result.after?.();

		return { kind: 'done' };
	}

	if (result.kind === 'help')
		return {
			kind: 'message',
			notice: notice_parts(
				'Type / in the composer to browse the commands.',
			),
		};

	if (result.kind === 'pick')
		return page_pick(result.pick, result.options);

	if (result.kind === 'history')
		return page_pick('history', result.options);

	if (result.kind === 'theme')
		return page_pick(
			'theme',
			settings.palettes.map(({ name }) => ({
				id: name,
				label: name,
				description: name === deps.settings.theme ? 'current' : '',
			})),
		);

	throw new Error(
		`${command.label} opens something only the terminal has, so it runs there.`,
	);
}

function page_pick(
	pick: keyof typeof pick_titles,
	options: readonly Choice[],
): PageOutcome {
	return {
		kind: 'pick',
		pick,
		title: pick_titles[pick],
		options: options.map(
			({
				id,
				label,
				description,
				group,
				hint,
				marker,
				legend,
				search,
			}) => ({
				id,
				label,
				description,
				group,
				hint,
				marker,
				legend,
				search,
			}),
		),
	};
}

const message = (text: string): PageOutcome => ({
	kind: 'message',
	notice: notice_parts(text),
});

// Applies the row `id` of a list a command opened, with the code the terminal
// runs when it chooses a row. `history` is not here: the page resumes a
// session with its resume action. A choice that is not a row of the list, or
// that fails, throws with the sentence to show.
export async function apply_page_pick(
	pick: string,
	id: string,
	deps: PageCommandDeps,
): Promise<PageOutcome> {
	const { chat, settings, models } = deps;

	if (pick === 'model') {
		if (!models)
			throw new Error(
				'Model providers are unavailable in this mode.',
			);

		if (!(await model_options(models)).some((o) => o.id === id))
			throw new Error(`${id} is not a model that is ready.`);

		return message(choose_model(settings, id));
	}

	if (pick === 'logout') {
		// Credentials change under the turn: it runs after, as /logout does.
		if (chat.phase !== 'idle') {
			chat.enqueue(`/logout ${id}`, [], 'command');

			return { kind: 'queued' };
		}

		const result = await logout_command(id, models);

		return message(String(result.text));
	}

	if (pick === 'theme') {
		if (!settings.palettes.some((t) => t.name === id))
			throw new Error(`No theme named ${id}.`);
		settings.set('theme', id);

		return message(`Theme · ${id}`);
	}

	throw new Error(`Unknown list ${pick}.`);
}
