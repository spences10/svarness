import type { SessionTrace, TraceRun } from '@svarness/domain';
import { compact, duration_text, money } from '../format.ts';

export function trace_ticks(ms: number) {
	if (ms <= 0) return [{ percent: 0, label: duration_text(0) }];
	const marks = ms >= 4 ? [0, 25, 50, 75, 100] : [0, 100];

	return marks.map((percent) => ({
		percent,
		label: duration_text((ms * percent) / 100),
	}));
}

export const trace_run_status = (run: TraceRun) => ({
	interrupted: run.spans.some((span) => span.interrupted),
	unfinished: run.spans.some((span) => span.ended_at === null),
});

// Checks sit outside the turn duration but share its display axis.
export function trace_extent(runs: readonly TraceRun[]) {
	let from = Infinity;
	let to = -Infinity;

	for (const run of runs) {
		from = Math.min(from, run.started_at);
		to = Math.max(to, run.ended_at);

		for (const span of run.spans) {
			if (span.kind !== 'check') continue;
			from = Math.min(from, span.started_at);
			to = Math.max(to, span.ended_at ?? span.started_at);
		}
	}

	return { from, to };
}

function trace_coverage(run: TraceRun) {
	const duration = { request: 0, tool: 0, check: 0 };

	const boundaries = run.spans.flatMap(
		({ started_at, ended_at, kind, duration_ms, tool_scope }) => {
			if (tool_scope !== 'nested') duration[kind] += duration_ms ?? 0;

			if (ended_at === null || ended_at <= started_at) return [];

			return [
				{ at: started_at, kind, delta: 1 },
				{ at: ended_at, kind, delta: -1 },
			];
		},
	);

	const { from, to } = trace_extent([run]);
	const elapsed_ms = Math.max(0, to - from);
	const active = { request: 0, tool: 0, check: 0 };
	const covered = { request: 0, tool: 0, check: 0, overlap: 0 };
	let unattributed_ms = elapsed_ms;
	let previous = from;

	for (const { at, kind, delta } of boundaries.sort(
		(a, b) => a.at - b.at,
	)) {
		const ms = at - previous;

		const kinds = (['request', 'tool', 'check'] as const).filter(
			(key) => active[key] > 0,
		);

		if (kinds.length) {
			covered[kinds.length > 1 ? 'overlap' : kinds[0]] += ms;
			unattributed_ms -= ms;
		}

		active[kind] += delta;
		previous = at;
	}

	return {
		elapsed_ms,
		model_ms: duration.request,
		tool_ms: duration.tool,
		check_ms: duration.check,
		total: duration.request + duration.tool + duration.check,
		model_elapsed_ms: covered.request,
		tool_elapsed_ms: covered.tool,
		check_elapsed_ms: covered.check,
		overlap_ms: covered.overlap,
		unattributed_ms,
	};
}

export function live_trace(
	trace: SessionTrace,
	now: number,
): SessionTrace {
	if (!trace.active_turn) return trace;

	const end = Math.max(now, trace.ended_at ?? 0);

	const prompts = trace.prompts.map((prompt) => {
		if (!prompt.runs.some((run) => run.turn_id === trace.active_turn))
			return prompt;

		return {
			...prompt,
			runs: prompt.runs.map((run) =>
				run.turn_id === trace.active_turn
					? { ...run, ended_at: end }
					: run,
			),
		};
	});

	return { ...trace, ended_at: end, prompts };
}

export function* trace_turns(trace: SessionTrace, turn?: number) {
	for (const { ordinal, runs } of trace.prompts) {
		if (turn !== undefined && ordinal + 1 !== turn) continue;

		for (const [index, run] of runs.entries())
			yield {
				run,
				running: run.turn_id === trace.active_turn,
				label:
					String(ordinal + 1) +
					(runs.length > 1 ? `.${index + 1}` : ''),
			};
	}
}

export function trace_activity(trace: SessionTrace) {
	const sum = { input: 0, output: 0, cost: 0, model: 0, tool: 0 };

	const turns = Array.from(trace_turns(trace), (turn) => {
		const { run } = turn;
		const coverage = trace_coverage(run);
		sum.input += run.input_tokens;
		sum.output += run.output_tokens;
		sum.cost += run.cost_usd;
		sum.model += coverage.model_ms;
		sum.tool += coverage.tool_ms;

		return { ...turn, ...trace_run_status(run), ...coverage };
	});

	const calls = turns.flatMap(({ run, label }) =>
		run.spans.map((span) => ({ label, span })),
	);

	const { tool: tools = [], request: requests = [] } = Object.groupBy(
		calls,
		({ span }) => span.kind,
	);

	const { direct = [], nested = [] } = Object.groupBy(
		tools,
		({ span }) => span.tool_scope ?? 'open',
	);

	const errors = direct.filter(({ span }) => span.failed).length;
	const failed = nested.filter(({ span }) => span.failed).length;
	const { input, output, cost, model, tool } = sum;
	const elapsed = (trace.ended_at ?? 0) - (trace.started_at ?? 0);

	const stats = [
		{
			label: 'Cost',
			value: money(cost),
			detail: `${requests.length} requests`,
		},
		{
			label: 'Tokens',
			value: compact(input + output),
			detail: `${compact(input)} in · ${compact(output)} out`,
		},
		{
			label: 'Turns',
			value: turns.length,
			detail: `${duration_text(elapsed)} elapsed`,
		},
		{
			label: 'Direct tool calls',
			value: direct.length,
			detail: `${errors} failed`,
			danger: errors > 0,
		},
		{
			label: 'Model time',
			value: duration_text(model),
			detail: requests.at(-1)?.span.name ?? 'No requests',
		},
		{
			label: 'Direct tool time',
			value: duration_text(tool),
			detail: nested.length
				? `${nested.length} nested · ${failed} failed`
				: 'Summed calls',
		},
	];

	return { turns, tools, requests, stats };
}

export type TraceActivity = ReturnType<typeof trace_activity>;
