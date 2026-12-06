import type { Conversation } from '@svarness/core';

// The words in the composer's title: what the app is doing right now.
export function status_text(
	chat: Pick<Conversation, 'activity' | 'phase'>,
	busy: string,
	reviewing: boolean,
) {
	if (busy) return busy;

	if (reviewing) return 'Review required';

	if (chat.activity) return 'Using ' + chat.activity;

	if (chat.phase === 'reverting')
		return 'Reverting files… Esc to stop';

	if (chat.phase === 'replying') return 'Replying… Esc to stop';

	if (chat.phase === 'checking') return 'Running check… Esc to stop';

	return 'Ready';
}
