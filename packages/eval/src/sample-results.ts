import type { Results, RunRecord } from './results.ts';

export function sample_run(
	model: string,
	passes: boolean[],
	extra: Partial<RunRecord> = {},
): RunRecord {
	return {
		case: 'c',
		attempt: 1,
		model,
		checks: passes.map((passed, i) => ({
			name: `check ${i}`,
			passed,
			exit_code: passed ? 0 : 1,
		})),
		passed: passes.every(Boolean),
		rounds: 2,
		input_tokens: 100,
		output_tokens: 10,
		cache_read_tokens: 0,
		cache_write_tokens: 0,
		cost_usd: 0.01,
		duration_ms: 1000,
		...extra,
	};
}

export const sample_results = (...runs: RunRecord[]): Results => ({
	version: 1,
	started_at: '2026-01-01T00:00:00.000Z',
	attempts: Math.max(1, ...runs.map((r) => r.attempt)),
	models: [...new Set(runs.map((r) => r.model))],
	runs,
});
