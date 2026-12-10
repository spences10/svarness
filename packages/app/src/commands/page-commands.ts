import type { Conversation } from '@svarness/core';
import { notice_parts, type NoticePart } from '@svarness/view';
import type { AppServices, ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import {
	command_of,
	commands_now,
	core_commands,
	takes_args,
} from './commands.ts';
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

// What running a command gave the page.
export type PageOutcome =
	| { kind: 'message'; notice: NoticePart[][] }
	// It changes the conversation and a reply is running: it runs after.
	| { kind: 'queued' }
	// It ran and has nothing to show.
	| { kind: 'done' };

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
export function page_commands(chat: Pick<Conversation, 'phase'>) {
	return commands_now(chat.phase === 'idle')
		.filter((c) => ids.has(c.id))
		.map((c): PageCommand => ({
			id: c.id,
			label: c.label,
			description: c.description,
			args: takes_args(c.id),
		}));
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
		throw new Error(
			`${text.trim().split(/\s/)[0]} runs in the terminal, not in the page.`,
		);

	// It would change the conversation under the turn: run it after.
	if (chat.phase !== 'idle' && command.changes) {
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

	throw new Error(
		`${command.label} opens something only the terminal has, so it runs there.`,
	);
}
