<script lang="ts">
	import type { TraceRun } from '@svarness/domain';
	import {
		clock_text,
		money,
		span_time_text,
		tokens_text,
		trace_rerun_text,
		trace_rewound_text,
		trace_undone_text,
		type TraceExplorer,
		type VisiblePrompt,
	} from '@svarness/presentation';
	import TraceWaterfall from '../primitives/trace-waterfall.svelte';

	let {
		prompt,
		session,
		selected,
		view,
		active_turn,
	}: {
		active_turn?: string;
		prompt: VisiblePrompt;
		session: string | undefined;
		selected: number | undefined;
		view: TraceExplorer;
	} = $props();

	const reverted_text = {
		undo: trace_undone_text,
		rewind: trace_rewound_text,
	};

	const notes = (reverted: TraceRun['reverted'], again: boolean) =>
		[reverted && reverted_text[reverted], again && trace_rerun_text]
			.filter(Boolean)
			.join('. ');
</script>

<section
	class="trace-prompt"
	aria-label="Prompt {prompt.ordinal + 1}"
>
	<h2>
		Prompt {prompt.ordinal + 1}
		<span class="muted">{clock_text(prompt.from)}</span>
		<span class="muted">
			{span_time_text(prompt.to - prompt.from)}
		</span>
	</h2>
	{#each prompt.runs as run (run.turn_id)}
		{const open = $derived(view.open(run, selected))}
		{const running = $derived(run.turn_id === active_turn)}
		{const note = $derived(notes(run.reverted, run.number > 1))}
		<details class="trace-run" {open}>
			<summary
				class="trace-run-head"
				onclick={(event) => {
					event.preventDefault();
					view.set_open(run, !open);
				}}
			>
				<strong>{open ? '▾' : '▸'} Run {run.number}</strong>
				{#if run.failures}<span class="trace-badge danger">
						{run.failures} failed
					</span>{/if}
				{#if run.interrupted}<span class="trace-badge warning">
						Interrupted
					</span>{/if}
				{#if running || run.unfinished}
					<span
						class={['trace-badge', running ? 'success' : 'muted']}
					>
						{running ? 'Running' : 'No end event'}
					</span>
				{/if}
				{#if note}<span class="warning">{note}</span>{/if}
				<span class="trace-stats muted">
					<span>{run.requests} requests</span>
					<span>{run.tools} direct tool calls</span>
					{#if run.nested_tools}<span>
							{run.nested_tools} nested
						</span>{/if}
				</span>
				<span class="trace-stats muted">
					<span>
						{tokens_text(run.input_tokens, run.output_tokens)}
					</span>
					{#if run.cost_usd}<span>{money(run.cost_usd)}</span>{/if}
				</span>
				<span class="trace-elapsed">
					{span_time_text(run.ended_at - run.started_at)} elapsed
				</span>
			</summary>
			{#if open}
				<TraceWaterfall
					{prompt}
					{run}
					{session}
					{selected}
					{running}
					by_cost={view.order === 'cost'}
				/>
			{/if}
		</details>
	{/each}
</section>
