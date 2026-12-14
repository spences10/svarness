import type { ChatMessage } from '@svarness/domain';

// The reply the user is most likely to send next, offered as ghost text
// they can accept with Tab. Two pure functions and the prompt: no
// rendering, no editor, nothing that knows where the text is shown.

export const max_suggestion_chars = 120;

// The suggestion is one short line, so it does not need room to think.
export const max_suggestion_tokens = 60;

// Enough of the reply to see what the next step is, without paying to send
// a whole long answer back.
const max_reply_chars = 4000;

export const suggestion_prompt = `You predict the next message a developer will type to their coding agent.
Reply with only that message, in the developer's voice, at most 15 words.
No quotes, no preamble. If there is no obvious next step, reply with nothing.`;

export type SuggestContext = {
	// The last thing the user asked.
	user: string;
	// The assistant's reply to it, trimmed to its end.
	reply: string;
};

// The last user message and the assistant reply to it. Thinking, tool
// output, commands and changes are never part of a suggestion: they are not
// the conversation the user is having.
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
	// The user message the reply answers, not merely the last one: a prompt
	// typed after a reply is a turn that has not happened yet.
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

// What the model is asked: the exchange, and nothing else.
export function suggestion_request(context: SuggestContext): string {
	return `Developer asked:\n${context.user}\n\nAgent replied:\n${context.reply}`;
}

// First line of the reply, without wrapping quotes; undefined when there is
// nothing worth offering.
export function clean_suggestion(text: string): string | undefined {
	const first = text.trim().split('\n')[0] ?? '';

	const line = first
		.trim()
		.replace(/^["'`“]+|["'`”]+$/gu, '')
		.trim();

	return line ? line.slice(0, max_suggestion_chars) : undefined;
}
