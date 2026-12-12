import type {
	AssistantMessage,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import { estimateTokens } from '@earendil-works/pi-coding-agent';
import type { ChatMessage } from '@svarness/core';

export type RoundMessage = AssistantMessage | ToolResultMessage;

// SAFETY: protocol.ts supplies only complete Pi rounds to on_round.
// Core forwards them in memory; restored messages never have this field.
export const tool_messages = (message: ChatMessage) =>
	(message.tool_context?.messages ?? []) as readonly RoundMessage[];

export function round_tokens(messages: readonly ChatMessage[]) {
	const results: { name: string; tokens: number }[] = [];
	let calls = 0;
	let thinking = 0;
	let text = 0;

	for (const message of messages) {
		for (const part of tool_messages(message)) {
			if (part.role === 'toolResult') {
				results.push({
					name: part.toolName,
					tokens: estimateTokens(part),
				});
				continue;
			}

			for (const block of part.content) {
				const tokens = estimateTokens({ ...part, content: [block] });

				if (block.type === 'toolCall') calls += tokens;
				else if (block.type === 'thinking') thinking += tokens;
				else text += tokens;
			}
		}
	}

	return { results, calls, thinking, text };
}
