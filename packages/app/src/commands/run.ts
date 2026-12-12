import type { Conversation } from '@svarness/core';
import type { NoticeContent } from '@svarness/view';
import { context_text, skills_text } from '../agent/commands.ts';
import type { AgentNav } from '../agent/nav.svelte.ts';
import { agents_command } from '../agent/slash.ts';
import type { ExtensionRun } from '../extensions/types.ts';
import { reload_command } from '../reload.ts';
import type { AppServices, ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { trust_command } from '../trust.ts';
import { usage_notice } from '../usage-text.ts';
import {
	parse_command,
	tools_help,
	type Choice,
} from './commands.ts';
import { eval_command } from './eval-command.ts';
import { observability_notice } from './observability-command.ts';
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
	undo_command,
	web_command,
} from './session-commands.ts';
import { storage_notice } from './storage-command.ts';
import {
	check_command,
	suggest_command,
} from './setting-commands.ts';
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
	'login',
] as const;

type Result<Panel> =
	| { kind: (typeof app_panels)[number] }
	| ExtensionRun<Panel>
	| { kind: 'queued' }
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
	result: Result<unknown>,
): result is { kind: (typeof app_panels)[number] } =>
	app_panels.some((kind) => kind === result.kind);

// The services a command needs, or an error naming what is missing.
function needed(services: AppServices | undefined, what: string) {
	if (!services) throw new Error(`${what} unavailable.`);

	return services;
}

// What the app mounts beside the core: extensions, and the agents panel.
type CommandParts<Panel> = {
	extensions?: {
		run(
			name: string,
			args: string,
		): Promise<ExtensionRun<Panel>> | undefined;
	};
	agents?: AgentNav;
	before?: number;
	page?: boolean;
};

// A bare list on the page only reads. A changing command waits for the
// reply or goes back before its neighbour, even if the reply just ended.
function queue_command(
	chat: Conversation,
	{ text, command, args }: ReturnType<typeof parse_command>,
	{ before, page }: CommandParts<unknown>,
) {
	if (
		!command?.changes ||
		(chat.phase === 'idle' && before === undefined)
	)
		return false;

	if (
		page &&
		!args &&
		['logout', 'history', 'resume'].includes(command.id)
	)
		return false;

	chat.enqueue(text, [], 'command', before);

	return true;
}

export async function run_command<Panel = never>(
	text: string,
	chat: Conversation,
	settings: Settings,
	services?: AppServices,
	models?: ModelServices,
	parts: CommandParts<Panel> = {},
): Promise<Result<Panel>> {
	const line = parse_command(text);

	if (queue_command(chat, line, parts)) return { kind: 'queued' };
	const { name, args } = line;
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
			return model_command(args.trim(), settings, models);
		case 'login':
			return login_command(models);
		case 'logout':
			return logout_command(args, models);

		case 'check':
			return check_command(args, chat, settings);
		case 'suggest':
			return suggest_command(args, settings);

		case 'tools':
			return { kind: 'message', text: tools_help };
		case 'history':
		case 'resume':
			return history_command(services);
		case 'new':
			return new_session_command(services);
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
		case 'eval':
			return eval_command(args, chat, settings, services);
		case 'usage':
			return message(usage_notice(needed(services, 'Usage history')));
		case 'observability':
			return message(
				observability_notice(needed(services, 'Observability'), args),
			);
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

		case 'agents':
			return agents_command(args, parts.agents);

		case 'web':
			return web_command(services);

		default:
			throw new Error(
				`Unknown command /${name}. Type /help to browse.`,
			);
	}
}
