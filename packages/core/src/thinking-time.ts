import type { ChatMessage } from '@svarness/domain';

// The model has started answering (or the turn ended): thinking time stops.
export function end_thinking(reply: ChatMessage, at = Date.now()) {
	const { thinking } = reply;

	if (thinking && thinking.ms === undefined)
		thinking.ms = Math.max(0, at - thinking.started_at);
}
