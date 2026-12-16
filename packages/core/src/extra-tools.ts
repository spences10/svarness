import type {
	ChatMessage,
	ExtraTool,
	ReplyInput,
} from '@svarness/domain';
import { run_change } from './change-run.ts';
import { run_command } from './command-run.ts';
import type { ConversationOptions } from './conversation-options.ts';
import { view_port } from './view-run.ts';

// Bind tools to this request's signal and the reply currently on screen.
export function reply_tools(
	{ writer, shell, views, extra_tools }: ConversationOptions,
	reply: () => ChatMessage,
	live: () => boolean,
	signal: AbortSignal,
) {
	return {
		on_change: writer
			? (request) =>
					run_change({ writer, reply: reply(), request, signal })
			: undefined,
		on_command: shell
			? (request) =>
					run_command({
						runner: shell,
						reply: reply(),
						request,
						signal,
					})
			: undefined,
		views: views ? view_port(views, reply, live, signal) : undefined,
		extra_tools: shown_tools(extra_tools?.() ?? [], reply, live),
	} satisfies Partial<ReplyInput>;
}

// An extension's tools as one reply offers them: what a call shows the user
// is added to the reply's text, if the reply is still running.
function shown_tools(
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
