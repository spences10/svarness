import type { SessionTrace, TraceSpan } from '@svarness/domain';
import { redact_text } from '@svarness/local';
import {
	duration_text,
	trace_activity,
	trace_capped_text,
	trace_empty_text,
	trace_rewound_text,
	trace_undone_text,
	type TraceActivity,
} from '@svarness/presentation';

const runs_shown = 3;
const failures_per_run = 3;

// Only identifiers, never error_text: it can contain commands and output.
function call_label(span: TraceSpan) {
	if (span.kind === 'check') return 'check';
	const model = span.kind === 'request';
	const name = span.model ?? span.name;
	const kind = model ? 'model' : 'tool';
	const identifier = model ? /^[\w./:-]{1,96}$/ : /^[\w.-]{1,96}$/;

	if (!identifier.test(name) || redact_text(name).count)
		return `${kind} (name withheld)`;

	return name === kind ? kind : `${kind} ${name}`;
}

function call_facts(span: TraceSpan) {
	return [
		call_label(span),
		span.interrupted && 'interrupted',
		span.exit_code !== null && `exit code ${span.exit_code}`,
		span.duration_ms !== null && duration_text(span.duration_ms),
		`span #${span.id}`,
	]
		.filter(Boolean)
		.join(' · ');
}

// A later request or call to the same tool may be relevant. Do not
// count a parallel call or report the same follow-up for every failure.
function follow_up(completed: TraceSpan[], failure: TraceSpan) {
	const same = (span: TraceSpan) =>
		span.kind === failure.kind &&
		(span.kind !== 'tool' || span.name === failure.name);

	const last_failure = completed.findLast(
		(span) => span.failed && same(span),
	);

	if (last_failure !== failure) return;

	return completed.findLast(
		(span) =>
			same(span) &&
			!span.failed &&
			!span.interrupted &&
			span.id > failure.id &&
			span.started_at >= failure.ended_at!,
	);
}

function trace_run_evidence({
	label,
	run,
	unfinished,
	running,
}: TraceActivity['turns'][number]) {
	const heading = [
		`Turn ${label}`,
		run.reverted === 'rewind' && trace_rewound_text,
		run.reverted === 'undo' && trace_undone_text,
		running && 'in progress',
		unfinished && 'unfinished calls',
	].filter(Boolean);

	// Parallel calls can finish in a different order from their starts.
	const completed = run.spans
		.filter((span) => span.ended_at !== null)
		.sort((a, b) => a.ended_at! - b.ended_at! || a.id - b.id);

	const failures = completed.filter((span) => span.failed);
	const omitted = failures.length - failures_per_run;
	const lines = [heading.join(' · ')];

	if (!failures.length) lines.push('No failures recorded.');

	// Keep the first failure and the most recent ones.
	if (omitted > 0) failures.splice(1, omitted);

	for (const [index, failure] of failures.entries()) {
		if (index === 1 && omitted > 0)
			lines.push(`… ${omitted} omitted …`);

		const status = index ? 'Failed' : 'First recorded failure';
		lines.push(`${status}: ${call_facts(failure)}`);

		if (failure.kind === 'check') continue;

		const later = follow_up(completed, failure);

		if (later)
			lines.push(`Later, no error recorded: ${call_facts(later)}`);
	}

	const check = completed.findLast((span) => span.kind === 'check');

	if (check && !check.failed) lines.push(call_facts(check));

	return lines.join('\n');
}

export function workflow_trace(
	trace: SessionTrace,
	turn?: number,
): string {
	const lines = [
		'Live session trace (/observability tui), not a saved checkpoint.',
	];

	if (trace.capped) lines.push(trace_capped_text);

	const prompts = trace.prompts.filter(
		({ ordinal }) => turn === undefined || ordinal + 1 === turn,
	);

	const { turns } = trace_activity({ ...trace, prompts });

	const runs = turns
		.filter(({ run }) => turn !== undefined || run.failures)
		.sort((a, b) => b.run.started_at - a.run.started_at);

	if (turn !== undefined && !turns.length)
		lines.push(`Turn ${turn} is not in the retained trace.`);
	else if (!turns.length) lines.push(trace_empty_text);
	else if (!runs.length) lines.push('No failures recorded.');
	else {
		if (runs.length > runs_shown)
			lines.push(
				`Showing the latest ${runs_shown} of ${runs.length} runs.`,
			);
		lines.push(...runs.slice(0, runs_shown).map(trace_run_evidence));

		if (runs.some(({ run }) => run.failures))
			lines.push('Later calls do not prove recovery.');
	}

	return lines.join('\n');
}
