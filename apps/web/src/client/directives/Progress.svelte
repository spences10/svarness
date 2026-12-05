<script lang="ts">
	import type { DirectiveArgs } from '@sth/directives';

	let { args }: { args: DirectiveArgs } = $props();

	const value = $derived(Number(args.value));
	const max = $derived(Number(args.max));
	const fraction = $derived(
		max > 0 ? Math.min(1, Math.max(0, value / max)) : 0,
	);
	const label = $derived(args.label ? String(args.label) : '');
</script>

<div class="progress">
	{#if label}<span class="muted">{label}</span>{/if}
	<progress
		class:done={fraction >= 1}
		value={fraction}
		max="1"
		aria-label={label || 'Progress'}
	></progress>
	<span>{Math.round(fraction * 100)}%</span>
</div>
