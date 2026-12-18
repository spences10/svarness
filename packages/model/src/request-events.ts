import type {
	AssistantMessage,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type {
	ReplyEvent,
	RequestRecord,
	ToolDisplay,
} from '@svarness/domain';
import * as v from 'valibot';
import { tool_result_text } from './tools/dispatch.ts';
import { workspace_input } from './tools/workspace.ts';

type RequestEvent = { type: 'request' } & RequestRecord;

export const failed_request = (
	started_at: number,
	stopped: boolean,
): RequestEvent => ({
	type: 'request',
	started_at,
	ended_at: Date.now(),
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
	error: stopped ? 'Request stopped.' : 'Request failed.',
});

export const finished_request = (
	reply: AssistantMessage & { context_window?: number },
	started_at: number,
): RequestEvent => ({
	type: 'request',
	provider: reply.provider,
	model: reply.model,
	...(v.is(v.string(), reply.responseModel) &&
		reply.responseModel && {
			response_model: reply.responseModel,
		}),
	started_at,
	ended_at: Date.now(),
	stop_reason: reply.stopReason,
	input_tokens: reply.usage?.input ?? 0,
	output_tokens: reply.usage?.output ?? 0,
	cache_read_tokens: reply.usage?.cacheRead ?? 0,
	cache_write_tokens: reply.usage?.cacheWrite ?? 0,
	cost_usd: reply.usage?.cost?.total ?? 0,
	...(reply.context_window && {
		context_window: reply.context_window,
	}),
});

export const finished_tool = (
	call: ToolCall,
	started_at: number,
	result: ToolResultMessage,
	display: ToolDisplay,
): ReplyEvent => ({
	type: 'tool_end',
	call_id: call.id,
	name: call.name,
	started_at,
	ended_at: Date.now(),
	is_error: result.isError,
	result_bytes: result.content.reduce(
		(sum, block) =>
			block.type === 'text'
				? sum + Buffer.byteLength(block.text)
				: sum,
		0,
	),
	detail: {
		...display,
		arguments: JSON.stringify(call.arguments ?? {}),
		...(call.name === 'codemode' && {
			script: workspace_input(call, 'code'),
		}),
		output: tool_result_text(result),
	},
});
