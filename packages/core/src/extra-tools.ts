import type { ChatMessage, ExtraTool } from '@svarness/domain';

export function reply_tools(
	tools: readonly ExtraTool[],
	reply: () => ChatMessage,
	live: () => boolean,
): ExtraTool[] {
	return tools.map((tool) => ({
		...tool,
		async run(args, signal, call_id) {
			const result = await tool.run(args, signal, call_id);
			const shown = result.shown?.trim();

			if (shown && live() && !signal.aborted)
				reply().text += `\n\n${shown}\n\n`;

			return result;
		},
	}));
}
