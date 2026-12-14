import { now } from '@svarness/app/clock.svelte';
import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import { set_directive_data, set_primitives } from '@svarness/ui';
import { terminal_primitives } from './primitives/index.ts';

// What the shared components need from the app: the terminal's drawing
// primitives, and the data the components in a reply may read (they never
// touch services or stores). Called while the app component starts.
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

			return current.usage(scope);
		},
		now,
		// Changes when a turn starts or finishes, so usage totals are re-read.
		revision: () => {
			const { chat } = app();

			return chat.phase === 'idle' ? chat.messages.length : undefined;
		},
	});
}
