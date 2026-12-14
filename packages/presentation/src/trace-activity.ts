import type { SessionTrace, TraceRun } from '@svarness/domain';
import { compact, duration_text, money } from './format.ts';

// Only show quarter ticks if they have distinct millisecond labels.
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

// Count each millisecond once, even when tools run in parallel. Only
// completed intervals can explain elapsed time between recorded events.
function trace_coverage(run: TraceRun) {
	const boundaries = run.spans.flatMap(
		({ started_at, ended_at, kind }) => {
			if (ended_at === null || ended_at <= started_at) return [];

			return [
				{ at: started_at, kind, delta: 1 },
				{ at: ended_at, kind, delta: -1 },
			];
		},
	);

	const elapsed_ms = Math.max(0, run.ended_at - run.started_at);
	const active = { request: 0, tool: 0, check: 0 };
	const covered = { request: 0, tool: 0, check: 0, overlap: 0 };
	let unattributed_ms = elapsed_ms;
	let previous = run.started_at;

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
		model_elapsed_ms: covered.request,
		tool_elapsed_ms: covered.tool,
		check_elapsed_ms: covered.check,
		overlap_ms: covered.overlap,
		unattributed_ms,
	};
}

// Project only the confirmed live run onto the browser clock. The stored
// intervals and completed-call totals stay unchanged.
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

// Session totals sum completed calls; the chart shows elapsed time.
export function trace_activity(trace: SessionTrace) {
	const turns = trace.prompts.flatMap(({ ordinal, runs }) =>
		runs.map((run, index) => {
			let model_ms = 0;
			let tool_ms = 0;
			let check_ms = 0;

			for (const span of run.spans) {
				const ms = span.duration_ms ?? 0;

				if (span.kind === 'request') model_ms += ms;
				else if (span.kind === 'tool') tool_ms += ms;
				else check_ms += ms;
			}

			const label =
				String(ordinal + 1) +
				(runs.length > 1 ? `.${index + 1}` : '');

			return {
				run,
				running: run.turn_id === trace.active_turn,
				label,
				model_ms,
				tool_ms,
				check_ms,
				total: model_ms + tool_ms + check_ms,
				...trace_run_status(run),
				...trace_coverage(run),
			};
		}),
	);

	const calls = turns.flatMap(({ run, label }) =>
		run.spans.map((span) => ({ label, span })),
	);

	const tools = calls.filter(({ span }) => span.kind === 'tool');

	const requests = calls.filter(
		({ span }) => span.kind === 'request',
	);

	const input = turns.reduce((sum, t) => sum + t.run.input_tokens, 0);

	const output = turns.reduce(
		(sum, t) => sum + t.run.output_tokens,
		0,
	);

	const cost = turns.reduce((sum, t) => sum + t.run.cost_usd, 0);
	const model = turns.reduce((sum, t) => sum + t.model_ms, 0);
	const tool = turns.reduce((sum, t) => sum + t.tool_ms, 0);
	const errors = tools.filter(({ span }) => span.failed).length;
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
			label: 'Tool calls',
			value: tools.length,
			detail: `${errors} failed`,
			danger: errors > 0,
		},
		{
			label: 'Model time',
			value: duration_text(model),
			detail: requests.at(-1)?.span.name ?? 'No requests',
		},
		{
			label: 'Tool time',
			value: duration_text(tool),
			detail: 'Summed calls',
		},
	];

	return { turns, tools, requests, stats };
}

export type TraceActivity = ReturnType<typeof trace_activity>;
