import {
	fauxAssistantMessage,
	fauxToolCall,
	type Context,
	type ToolCall,
	type ToolResultMessage,
} from '@earendil-works/pi-ai';
import type {
	ReplyEvent,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/core';
import { bind_model } from '../protocol.ts';

export function tool_call(
	id: string,
	name: string,
	args: ToolCall['arguments'],
) {
	return fauxToolCall(name, args, { id });
}

export function tool_text(result: ToolResultMessage) {
	const first = result.content[0];

	return first.type === 'text' ? first.text : '';
}

type ToolReplyOptions = Pick<
	ReplyInput,
	'extra_tools' | 'widgets' | 'views' | 'recall'
> & {
	tools?: WorkspaceTools;
	capabilities?: string;
};

// Inspect the prompt and tools without running any calls.
export async function offered_context(options?: ToolReplyOptions) {
	const { requests } = await tool_reply([], options);

	return requests[0];
}

export async function tool_reply(
	calls: ToolCall[],
	{ tools, capabilities, ...input }: ToolReplyOptions = {},
) {
	const requests: Context[] = [];
	const events: ReplyEvent[] = [];

	const info = {
		api: 'openai-responses',
		provider: 'openai',
		id: 'test',
	} as const;

	const answer = {
		...fauxAssistantMessage('Done.', { timestamp: 0 }),
		api: info.api,
		provider: info.provider,
		model: info.id,
	};

	const model = bind_model(
		async (build) => {
			requests.push(build(info));

			return calls.length > 0 && requests.length === 1
				? { ...answer, stopReason: 'toolUse', content: calls }
				: answer;
		},
		tools,
		capabilities,
	);

	await model.reply({
		messages: [],
		signal: new AbortController().signal,
		on_event: (event) => events.push(event),
		...input,
	});

	const replies = (requests[1]?.messages ?? []).filter(
		(message) => message.role === 'toolResult',
	);

	const results = replies.map(
		(reply) => [reply.isError, tool_text(reply)] as const,
	);

	return { requests, events, replies, results };
}
