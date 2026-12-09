<script lang="ts">
	import Progress from './progress.svelte';
	import { view_number, text_of, view_theme } from './views.ts';

	let {
		value,
		max,
		label,
	}: { value?: unknown; max?: unknown; label?: unknown } = $props();

	const theme = view_theme();
</script>

<Progress
	args={{
		value: view_number(value, 0),
		max: view_number(max, 100),
		label: text_of(label),
	}}
	theme={theme()}
/>
