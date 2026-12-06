<!-- A `:::chart` directive as the terminal draws it: text bars. -->
<script lang="ts">
	import { bar_parts } from '#lib/bars.ts';

	export type ChartRow = {
		label: string;
		value: number;
		bar: string;
	};

	let { title, rows }: { title: string; rows: readonly ChartRow[] } =
		$props();
</script>

<div>
	<div class="m-heading">{title}</div>
	<div class="m-rows">
		{#each rows as row (row.label)}
			{@const [filled, rest] = bar_parts(row.bar)}
			<span>{row.label}</span>
			<span
				><span class="m-accent">{filled}</span><span class="m-muted"
					>{rest}</span
				></span
			>
			<span>{row.value}</span>
		{/each}
	</div>
</div>
