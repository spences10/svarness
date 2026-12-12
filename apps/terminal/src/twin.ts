import {
	apply_page_pick,
	page_commands,
	page_refusal,
	run_page_command,
	type PageCommandDeps,
} from '@svarness/app/commands/page-commands';
import { twin_file } from '@svarness/app/transcript/link-href';
import type { TwinLauncher } from '@svarness/app/twin';
import type { Conversation } from '@svarness/core';
import type { WebOptions } from '@svarness/web';
import { version } from './version.ts';

// What the twin follows: the terminal's settings and themes, and the
// header's model name. `run` is what the commands the page runs need besides
// the conversation and services: the app's own settings and models. Absent:
// the page has no commands.
export type TwinWeb = Pick<WebOptions, 'settings' | 'extensions'> & {
	cwd: string;
	model_name?(): string;
	run?: Pick<PageCommandDeps, 'settings' | 'models'>;
};

// Starts the browser twin for the live conversation, on first use.
export const twin_launcher =
	(web: TwinWeb): TwinLauncher =>
	(chat: Conversation, services) =>
		import('@svarness/web').then(({ start_web }) =>
			start_web({
				conversation: chat,
				// The twin's splash shows the version too.
				services: {
					...services,
					read_file: async (path) =>
						services.read_file(await twin_file(web.cwd, path)),
					version: () => version,
					model_name: () => web.model_name?.() ?? '',
				},
				settings: web.settings,
				extensions: web.extensions,
				commands: web.run && {
					list: (viewing) => page_commands(chat, viewing),
					refusal: page_refusal,
					run: (line, before) =>
						run_page_command(
							line,
							{ chat, services, ...web.run! },
							before,
						),
					pick: (pick, id) =>
						apply_page_pick(pick, id, {
							chat,
							services,
							...web.run!,
						}),
				},
			}),
		);
