import {
	fauxAssistantMessage,
	fauxToolCall,
	type Context,
	type ToolCall,
} from '@earendil-works/pi-ai';
import type {
	ReplyEvent,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/domain';
import type { AgentContext } from '../agent-context.ts';
import { bind_model } from '../protocol.ts';

export function tool_call(
	id: string,
	name: string,
	args: ToolCall['arguments'],
) {
	return fauxToolCall(name, args, { id });
}

type ToolReplyOptions = Pick<
	ReplyInput,
	'views' | 'widgets' | 'extra_tools' | 'recall'
> & {
	calls?: ToolCall[];
	tools?: WorkspaceTools;
	capabilities?: string;
	agent?: () => AgentContext;
};

// Ask for one round of tools, if supplied, then finish with the given text.
export async function tool_reply(
	text: string,
	{ calls, tools, capabilities, agent, ...ports }: ToolReplyOptions,
) {
	const info = {
		api: 'openai-responses',
		provider: 'openai',
		id: 'test',
	} as const;

	const requests: Context[] = [];
	const events: ReplyEvent[] = [];

	const model = bind_model(
		async (build) => {
			requests.push(build(info));
			const round = requests.length === 1 ? calls : undefined;

			return {
				...fauxAssistantMessage(round ?? text, {
					timestamp: 0,
					stopReason: round ? 'toolUse' : 'stop',
				}),
				api: info.api,
				provider: info.provider,
				model: info.id,
			};
		},
		tools,
		capabilities,
		undefined,
		agent,
	);

	await model.reply({
		messages: [],
		signal: new AbortController().signal,
		on_event: (event) => events.push(event),
		...ports,
	});

	const results = (requests[1]?.messages ?? [])
		.filter((m) => m.role === 'toolResult')
		.map((m) => [
			m.isError,
			m.content[0].type === 'text' ? m.content[0].text : '',
		]);

	return { requests, events, results };
}
