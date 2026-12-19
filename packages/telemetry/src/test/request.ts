import type { RequestRecord } from '@svarness/domain';

export const request = (
	n: number,
	overrides: Partial<RequestRecord> = {},
): RequestRecord => ({
	provider: 'openai',
	model: 'm',
	started_at: 1000 * n,
	ended_at: 1000 * n + 500,
	stop_reason: 'stop',
	input_tokens: 100,
	output_tokens: 10,
	cache_read_tokens: 5,
	cache_write_tokens: 0,
	cost_usd: 0.25,
	...overrides,
});
