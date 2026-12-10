import { now } from '@svarness/app/clock.svelte';
import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import { set_directive_data, set_primitives } from '@svarness/ui';
import { terminal_primitives } from './primitives/index.ts';

// What the shared components need from the app: the terminal's drawing
// primitives, and the data the components in a reply may read (they never
// touch services or stores). Called while the app component starts.
export function provide_ui_contexts(
	chat: () => Pick<Conversation, 'phase' | 'messages'>,
	services: () => AppServices | undefined,
) {
	set_primitives(terminal_primitives());

	set_directive_data({
		usage(scope) {
			const current = services();

			if (!current) throw new Error('Usage history unavailable.');

			return current.usage(scope);
		},
		now,
		// Changes when a turn starts or finishes, so usage totals are re-read.
		revision: () =>
			chat().phase === 'idle' ? chat().messages.length : undefined,
	});
}
