import type { AssistantMessage } from '@earendil-works/pi-ai';
import type { ReplyEvent } from '@svarness/core';

// The record of a request that failed or was stopped.
export const failed_request = (
	started_at: number,
	stopped: boolean,
): ReplyEvent => ({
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

// The record of a request that finished.
export const finished_request = (
	reply: AssistantMessage,
	started_at: number,
): ReplyEvent => ({
	type: 'request',
	provider: reply.provider,
	model: reply.model,
	started_at,
	ended_at: Date.now(),
	stop_reason: reply.stopReason,
	input_tokens: reply.usage?.input ?? 0,
	output_tokens: reply.usage?.output ?? 0,
	cache_read_tokens: reply.usage?.cacheRead ?? 0,
	cache_write_tokens: reply.usage?.cacheWrite ?? 0,
	cost_usd: reply.usage?.cost?.total ?? 0,
});
