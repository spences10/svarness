import type { ChatMessage, ReplyInput } from '@svarness/domain';
import { run_change } from '../change/run.ts';
import { run_command } from '../command-run.ts';
import type { ConversationOptions } from '../conversation-options.ts';
import type { Conversation } from '../conversation.svelte.ts';
import { reply_tools } from '../extra-tools.ts';
import { record_round } from '../steering.ts';
import { view_port } from '../view-run.ts';
import { widget_port } from '../widget-port.ts';
import { record_reply_event } from './telemetry.ts';

export function reply_ports(
	chat: Conversation,
	options: ConversationOptions,
	at: () => ChatMessage,
	live: () => boolean,
	turn_signal: AbortSignal,
) {
	const { writer, shell, views, extra_tools } = options;

	return {
		on_round: (round) => live() && record_round(at(), round),
		on_event: (event) =>
			live() && record_reply_event(chat, at(), event),
		context: options.context?.(),
		hooks: options.hooks?.(),
		on_change: writer
			? (request, signal = turn_signal) =>
					run_change({ writer, reply: at(), request, signal })
			: undefined,
		on_command: shell
			? (request, signal = turn_signal) =>
					run_command({ runner: shell, reply: at(), request, signal })
			: undefined,
		widgets: chat.sources.length
			? widget_port(chat, live)
			: undefined,
		views: views
			? view_port(views, at, live, turn_signal)
			: undefined,
		recall: options.recall,
		extra_tools: reply_tools(extra_tools?.() ?? [], at, live),
	} satisfies Partial<ReplyInput>;
}
