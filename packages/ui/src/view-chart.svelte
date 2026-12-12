<script lang="ts">
	import ChartPlot from './chart-plot.svelte';
	import { text_of, view_rows, view_theme } from './views.ts';

	let {
		title,
		type,
		rows,
	}: { title?: unknown; type?: unknown; rows?: unknown } = $props();

	const theme = view_theme();
</script>

<ChartPlot
	bars={view_rows(rows)}
	theme={theme()}
	title={text_of(title)}
	spark={type === 'sparkline'}
	max_label_width={40}
/>
