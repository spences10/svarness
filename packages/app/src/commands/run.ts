import type { Conversation } from '@svarness/core';
import type { ExtensionResult } from '@svarness/domain';
import type { NoticeContent } from '@svarness/presentation';
import { context_text, skills_text } from '../agent/commands.ts';
import { reload_command } from '../reload.ts';
import type { AppServices, ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { trust_command } from '../trust.ts';
import { usage_notice } from '../usage-text.ts';
import { tools_help, type Choice } from './commands.ts';
import { observability_command } from './observability-command.ts';
import {
	login_command,
	logout_command,
	model_command,
} from './provider-commands.ts';
import {
	compact_command,
	history_command,
	name_command,
	new_session_command,
	rewind_command,
	session_command,
	undo_command,
} from './session-commands.ts';
import { suggest_command } from './setting-commands.ts';
import { skill_command, skill_prefix } from './skill-command.ts';
import { storage_notice } from './storage-command.ts';
import {
	pin_command,
	unwatch_command,
	watch_command,
	widgets_command,
} from './widget-commands.ts';

const app_panels = [
	'help',
	'theme',
	'settings',
	'rewind',
	'trace',
	'login',
] as const;

type Result =
	| { kind: (typeof app_panels)[number] }
	| ExtensionResult
	| { kind: 'message'; text: NoticeContent }
	| { kind: 'history'; options: Choice[] }
	| {
			kind: 'pick';
			pick: 'model' | 'logout';
			title: string;
			options: Choice[];
	  };

const message = (text: NoticeContent) =>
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

type CommandExtensions = {
	readonly commands: readonly Choice[];
	run(
		name: string,
		args: string,
	): Promise<ExtensionResult> | undefined;
};

function split_slash(text: string, available?: readonly Choice[]) {
	const [, name, args = ''] = /^\/(\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	const skill = name.startsWith(skill_prefix);

	// Skills use the current catalogue. Other commands must be enabled.
	if (
		name &&
		!skill &&
		available &&
		!available.some((c) => c.id === name)
	)
		throw unknown_command(name);

	return { name, args, skill };
}

export async function run_command(
	text: string,
	chat: Conversation,
	settings: Settings,
	services?: AppServices,
	models?: ModelServices,
	extensions?: CommandExtensions,
): Promise<Result> {
	const { name, args, skill } = split_slash(
		text,
		extensions?.commands,
	);

	if (skill)
		return skill_command(chat, services?.agent_info?.(), name, args);
	const own = extensions?.run(name, args);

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
			return model_command(args.trim(), settings, models);
		case 'login':
			return login_command(models);
		case 'logout':
			return logout_command(args, models);

		case 'suggest':
			return suggest_command(args, settings);

		case 'tools':
			return { kind: 'message', text: tools_help };
		case 'history':
		case 'resume':
			return history_command(services);
		case 'new':
			return new_session_command(services);
		case 'session':
			return session_command(needed(services, 'Session storage'));
		case 'name':
			return name_command(args, services);
		case 'reload':
			return reload_command(services);

		case 'undo':
			return undo_command(chat);
		case 'compact':
			return compact_command(args, chat);

		case 'rewind':
			return rewind_command(chat);
		case 'usage': {
			const source = needed(services, 'Usage history');

			return message(usage_notice(source, chat.messages));
		}

		case 'observability':
			return observability_command(services, args, chat.phase);
		case 'storage':
			return message(storage_notice(services, args));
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

		default:
			throw unknown_command(name);
	}
}

const unknown_command = (name: string) =>
	new Error(`Unknown command /${name}. Type /help to browse.`);
