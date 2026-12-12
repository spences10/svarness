import type { Conversation } from '@svarness/core';
import {
	command_pick,
	notice_parts,
	type CommandOutcome,
	type NoticeContent,
	type PickerCommand,
} from '@svarness/view';
import { choose_model, model_options } from '../model-choices.ts';
import type { AppServices, ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import {
	command_of,
	commands_now,
	core_commands,
	parse_command,
	takes_args,
	targets_agent,
} from './commands.ts';
import { run_command } from './run.ts';

// What the commands need of the app that runs them: the same objects the
// terminal passes to run_command.
export type PageCommandDeps = {
	chat: Conversation;
	settings: Settings;
	services?: AppServices;
	models?: ModelServices;
};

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
		.map((c): PickerCommand => ({
			id: c.id,
			label: c.label,
			description: c.description,
			args: takes_args(c.id),
		}));
}

// Why the page may not run this line: it names no command, or one only the
// terminal has.
export function page_refusal(text: string) {
	const { label, command } = parse_command(text);

	return command
		? `${label} runs in the terminal, not in the page.`
		: `Unknown command ${label}. Type /help to browse.`;
}

// Runs a slash command for the page as the terminal runs it, minus what only
// the terminal has: panels and pickers. A refusal or a failure throws, with
// the sentence to show.
export async function run_page_command(
	text: string,
	deps: PageCommandDeps,
	before?: number,
): Promise<CommandOutcome> {
	const { chat, settings, services, models } = deps;
	const command = command_of(text);

	if (!command || !ids.has(command.id))
		throw new Error(page_refusal(text));

	const result = await run_command(
		text,
		chat,
		settings,
		services,
		models,
		{ page: true, before },
	);

	if (result.kind === 'queued' || result.kind === 'pick')
		return result;

	if (result.kind === 'message') return message(result.text);

	if (result.kind === 'done') {
		result.after?.();

		return { kind: 'done' };
	}

	if (result.kind === 'help')
		return message('Type / in the composer to browse the commands.');

	if (result.kind === 'history')
		return command_pick('history', result.options);

	if (result.kind === 'theme')
		return command_pick(
			'theme',
			settings.palettes.map(({ name }) => ({
				id: name,
				label: name,
				description: name === settings.theme ? 'current' : '',
			})),
		);

	throw new Error(
		`${command.label} opens something only the terminal has, so it runs there.`,
	);
}

const message = (text: NoticeContent): CommandOutcome => ({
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
): Promise<CommandOutcome> {
	const { settings, models } = deps;

	if (pick === 'model') {
		if (!models)
			throw new Error(
				'Model providers are unavailable in this mode.',
			);

		if (!(await model_options(models)).some((o) => o.id === id))
			throw new Error(`${id} is not a model that is ready.`);

		return message(choose_model(settings, id));
	}

	if (pick === 'logout')
		return run_page_command(`/logout ${id}`, deps);

	if (pick === 'theme') {
		if (!settings.palettes.some((t) => t.name === id))
			throw new Error(`No theme named ${id}.`);
		settings.set('theme', id);

		return message(`Theme · ${id}`);
	}

	throw new Error(`Unknown list ${pick}.`);
}
