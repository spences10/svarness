import type { TwinLauncher } from '@svarness/app/twin';
import type { Conversation } from '@svarness/core';
import type { WebOptions } from '@svarness/web';
import { version } from './version.ts';

// What the twin follows: the terminal's settings and themes, and the
// header's model name.
export type TwinWeb = Pick<
	WebOptions,
	'settings' | 'themes' | 'extensions'
> & { model_name?(): string };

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
					version: () => version,
					model_name: () => web.model_name?.() ?? '',
				},
				settings: web.settings,
				themes: web.themes,
				extensions: web.extensions,
			}),
		);
