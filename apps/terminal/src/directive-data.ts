import type { Conversation } from '@svarness/core';
import { set_directive_data } from '@svarness/ui';
import type { AppServices } from './services.ts';

// Data the components in a reply may read; they never touch services or
// stores. Called while the app component starts.
export function provide_directive_data(
	chat: () => Pick<Conversation, 'phase' | 'messages'>,
	services: () => AppServices | undefined,
) {
	set_directive_data({
		usage(scope) {
			const current = services();

			if (!current) throw new Error('Usage history unavailable.');

			return current.usage(scope);
		},
		// Changes when a turn starts or finishes, so usage totals are re-read.
		revision: () =>
			chat().phase === 'idle' ? chat().messages.length : undefined,
	});
}
