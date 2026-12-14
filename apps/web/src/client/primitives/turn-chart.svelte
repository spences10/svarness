<script lang="ts">
	import {
		duration_text,
		trace_ticks,
		type TraceActivity,
	} from '@svarness/view';

	let { turns }: { turns: TraceActivity['turns'] } = $props();

	const peak = $derived(
		Math.max(0, ...turns.map((t) => t.elapsed_ms)),
	);

	const series = [
		{ field: 'model_elapsed_ms', label: 'Model' },
		{ field: 'tool_elapsed_ms', label: 'Tools' },
		{ field: 'check_elapsed_ms', label: 'Checks' },
		{ field: 'overlap_ms', label: 'Overlap' },
		{ field: 'unattributed_ms', label: 'Unattributed' },
	] as const;

	const visible = $derived(
		series.filter(
			({ field }) =>
				field !== 'overlap_ms' || turns.some((t) => t.overlap_ms > 0),
		),
	);

	function describe(turn: TraceActivity['turns'][number]) {
		return [
			`Turn ${turn.label}`,
			turn.interrupted && 'Interrupted',
			turn.unfinished && 'No end event',
			`${duration_text(turn.elapsed_ms)} elapsed`,
			...visible.map(
				({ field, label }) =>
					`${label} ${duration_text(turn[field])}`,
			),
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

<section class="turn-chart" aria-label="Elapsed time by turn">
	<header>
		<h2>Elapsed time by turn</h2>
		{#each visible as item (item.field)}
			<small class={item.field}>{item.label}</small>
		{/each}
	</header>
	<div class="turn-plot">
		<div class="turn-axis muted" aria-hidden="true">
			{#each trace_ticks(peak) as tick (tick.percent)}
				<small>{tick.label}</small>
			{/each}
		</div>
		<div class="turn-bars">
			{#each turns as turn (turn.run.turn_id)}
				{@const label = describe(turn)}
				<div
					class="turn-stack"
					role="img"
					aria-label={label}
					title={label}
				>
					{#each visible as item (item.field)}
						<span
							class={item.field}
							style:height="{peak
								? (100 * turn[item.field]) / peak
								: 0}%"
						></span>
					{/each}
					<small class={{ warning: turn.interrupted }}
						>{turn.label}{turn.interrupted ? '!' : ''}</small
					>
				</div>
			{/each}
		</div>
	</div>
	<small class="muted"
		>Parallel calls count once. Unattributed time falls outside
		completed calls.</small
	>
</section>
