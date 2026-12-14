import type {
	AssistantMessage,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type { ChatMessage } from '@svarness/domain';
import { content_tokens } from './token-estimates.ts';

export type RoundMessage = AssistantMessage | ToolResultMessage;

// SAFETY: protocol.ts supplies only complete Pi rounds to on_round.
// History round-trips those messages as JSON, masking secrets on save.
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
					tokens: content_tokens(part.content),
				});
				continue;
			}

			for (const block of part.content) {
				const tokens = content_tokens([block]);

				if (block.type === 'toolCall') calls += tokens;
				else if (block.type === 'thinking') thinking += tokens;
				else text += tokens;
			}
		}
	}

	return { results, calls, thinking, text };
}
