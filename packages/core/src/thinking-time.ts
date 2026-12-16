import type { ChatMessage } from '@svarness/domain';

export function end_thinking(reply: ChatMessage, at = Date.now()) {
	const { thinking } = reply;

	if (thinking && thinking.ms === undefined)
		thinking.ms = Math.max(0, at - thinking.started_at);
}
