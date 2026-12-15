import type {
	ChangeRequest,
	ChatMessage,
	CommandRequest,
} from '@svarness/domain';
import { run_change } from './change-run.ts';
import { run_command } from './command-run.ts';
import type { ConversationOptions } from './conversation-options.ts';
import type { Conversation } from './conversation.svelte.ts';
import { reply_tools } from './extra-tools.ts';
import { view_port } from './view-run.ts';
import { widget_port } from './widget-port.ts';

// What the model may do in this reply, beyond reading. Steering can
// change the reply that receives the next tool's result.
export function reply_ports(
	chat: Conversation,
	{
		writer,
		shell,
		views,
		recall,
		extra_tools,
		context,
		hooks,
	}: ConversationOptions,
	at: () => ChatMessage,
	live: () => boolean,
	running: () => ChatMessage | undefined,
	signal: AbortSignal,
) {
	return {
		context: context?.(),
		hooks: hooks?.(),
		on_change: writer
			? (request: ChangeRequest) =>
					run_change({ writer, reply: at(), request, signal })
			: undefined,
		on_command: shell
			? (request: CommandRequest) =>
					run_command({ runner: shell, reply: at(), request, signal })
			: undefined,
		widgets: chat.sources.length
			? widget_port(chat, live)
			: undefined,
		views: views
			? view_port(views, at, [live, running], signal)
			: undefined,
		recall,
		extra_tools: reply_tools(extra_tools?.() ?? [], at, live),
	};
}
