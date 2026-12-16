import type { ChatMessage } from '@svarness/domain';

export const max_suggestion_chars = 120;

export const max_suggestion_tokens = 60;

const max_reply_chars = 4000;

export const suggestion_prompt = `You predict the next message a developer will type to their coding agent.
Reply with only that message, in the developer's voice, at most 15 words.
No quotes, no preamble. If there is no obvious next step, reply with nothing.`;

export type SuggestContext = {
	user: string;
	reply: string;
};

export function suggestion_context(
	messages: readonly ChatMessage[],
): SuggestContext | undefined {
	let reply_at = -1;

	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i].role === 'assistant' && messages[i].text.trim()) {
			reply_at = i;
			break;
		}
	}

	if (reply_at < 0) return undefined;
	let user = '';

	for (let i = reply_at - 1; i >= 0; i--) {
		if (messages[i].role === 'user' && messages[i].text.trim()) {
			user = messages[i].text.trim();
			break;
		}
	}

	if (!user) return undefined;

	return {
		user,
		reply: messages[reply_at].text.trim().slice(-max_reply_chars),
	};
}

export function suggestion_request(context: SuggestContext): string {
	return `Developer asked:\n${context.user}\n\nAgent replied:\n${context.reply}`;
}

export function clean_suggestion(text: string): string | undefined {
	const first = text.trim().split('\n')[0] ?? '';

	const line = first
		.trim()
		.replace(/^["'`“]+|["'`”]+$/gu, '')
		.trim();

	return line ? line.slice(0, max_suggestion_chars) : undefined;
}
