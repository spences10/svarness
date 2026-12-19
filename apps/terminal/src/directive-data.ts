import { now } from '@svarness/app/clock.svelte';
import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import { set_directive_data, set_primitives } from '@svarness/ui';
import { terminal_primitives } from './primitives/index.ts';

export function provide_ui_contexts(
	app: () => {
		chat: Pick<Conversation, 'phase' | 'messages'>;
		services: AppServices | undefined;
		settings: { reduce_motion: string; badge_style: string };
	},
) {
	set_primitives(
		terminal_primitives(() => app().settings.reduce_motion === 'on'),
	);

	set_directive_data({
		badge_style: () => app().settings.badge_style,
		usage(scope) {
			const current = app().services;

			if (!current) throw new Error('Usage history unavailable.');

			return current.usage(scope, 'totals');
		},
		now,
		revision: () => {
			const { chat } = app();

			return chat.phase === 'idle' ? chat.messages.length : undefined;
		},
	});
}
