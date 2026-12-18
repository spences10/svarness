<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		kind = 'info',
		children,
	}: {
		kind?: 'info' | 'success' | 'warning' | 'danger';
		children: Snippet;
	} = $props();
</script>

<span
	class={[
		'inline-block rounded px-1.5 font-mono text-xs leading-5 font-semibold text-background',
		{
			info: 'bg-link',
			success: 'bg-(--success)',
			warning: 'bg-(--warning)',
			danger: 'bg-destructive',
		}[kind],
	]}
>
	{@render children()}
</span>
