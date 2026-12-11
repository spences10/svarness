<script lang="ts">
	import type { TracePrompt, TraceRun } from '@svarness/core';
	import {
		compact,
		money,
		trace_hash,
		trace_rerun_text,
		trace_rewound_text,
		trace_undone_text,
	} from '@svarness/view';
	import { time_bar, clock_text, span_time_text } from './model.ts';

	// One prompt: each run as a row for the turn, then its model requests
	// and tool calls on the prompt's own time axis.
	let {
		prompt,
		session,
		selected,
		failures_only,
	}: {
		prompt: TracePrompt;
		// The address's session: the link keeps the address as it is.
		session: string | undefined;
		selected: number | undefined;
		failures_only: boolean;
	} = $props();

	const reverted_text = {
		undo: trace_undone_text,
		rewind: trace_rewound_text,
	};

	// What to say about a run: how it was taken back, and that it ran again.
	const notes = (reverted: TraceRun['reverted'], again: boolean) =>
		[reverted && reverted_text[reverted], again && trace_rerun_text]
			.filter(Boolean)
			.join(' · ');

	const from = $derived(
		Math.min(...prompt.runs.map((run) => run.started_at)),
	);

	const to = $derived(
		Math.max(...prompt.runs.map((run) => run.ended_at)),
	);
</script>

<section
	class="trace-prompt"
	aria-label="Prompt {prompt.ordinal + 1}"
>
	<h2>
		Prompt {prompt.ordinal + 1}
		<span class="muted"
			>{clock_text(from)} · {span_time_text(to - from)}</span
		>
	</h2>
	{#each prompt.runs as run, index (run.turn_id)}
		{@const whole = time_bar(run.started_at, run.ended_at, from, to)}
		<div class="trace-run">
			<p class="trace-run-head">
				<strong>Turn</strong>
				<span class="muted">
					{run.requests} requests · {run.tools} tool calls
				</span>
				{#if run.failures}<span class="danger"
						>{run.failures} failed</span
					>{/if}
				<span class="muted">
					{compact(run.input_tokens)} in · {compact(
						run.output_tokens,
					)} out{run.cost_usd ? ` · ${money(run.cost_usd)}` : ''}
				</span>
				{#if notes(run.reverted, prompt.runs.length > 1 && index > 0)}
					<span class="warning"
						>{notes(
							run.reverted,
							prompt.runs.length > 1 && index > 0,
						)}</span
					>
				{/if}
			</p>
			<div class="trace-track turn" aria-hidden="true">
				<span
					class="trace-bar"
					style:left="{whole.left}%"
					style:width="{whole.width}%"
				></span>
			</div>
			<ul class="trace-spans">
				{#each run.spans as span (span.id)}
					{#if !failures_only || span.failed}
						{@const place = time_bar(
							span.started_at,
							span.ended_at,
							from,
							to,
						)}
						<li>
							<a
								class="trace-span {span.kind}"
								class:failed={span.failed}
								class:selected={span.id === selected}
								href={trace_hash({ session, span: span.id })}
								aria-current={span.id === selected
									? 'true'
									: undefined}
							>
								<span class="trace-name">
									{span.failed ? '✗ ' : ''}{span.name}
								</span>
								<span class="trace-track">
									<span
										class="trace-bar"
										class:open={span.ended_at === null}
										style:left="{place.left}%"
										style:width="{place.width}%"
									></span>
								</span>
								<span class="trace-time muted"
									>{span_time_text(span.duration_ms)}</span
								>
							</a>
						</li>
					{/if}
				{/each}
			</ul>
		</div>
	{/each}
</section>
