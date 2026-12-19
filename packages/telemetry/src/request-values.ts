import type { RequestRecord } from '@svarness/domain';

export function request_values(r: RequestRecord) {
	return [
		r.provider ?? null,
		r.model ?? null,
		r.started_at,
		r.ended_at,
		r.stop_reason ?? null,
		r.input_tokens,
		r.output_tokens,
		r.cache_read_tokens,
		r.cache_write_tokens,
		r.cost_usd,
		r.error ?? null,
	] as const;
}
