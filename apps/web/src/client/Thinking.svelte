<script lang="ts">
	import { onMount } from 'svelte';
	import type { WireThinking } from '../wire';
	import { elapsed_text, latest_line } from './thinking';

	let {
		thinking,
		streaming,
	}: { thinking: WireThinking; streaming: boolean } = $props();

	const active = $derived(streaming && thinking.ms === undefined);
	let now = $state(Date.now());

	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);

		return () => clearInterval(timer);
	});

	const elapsed = $derived(
		thinking.ms ??
			(active ? Math.max(0, now - thinking.started_at) : 0),
	);

	const text = $derived(thinking.text.trim());
	const visible = $derived(active || !!text || elapsed >= 1000);

	const label = $derived(
		(active ? 'Thinking… ' : 'Thought for ') + elapsed_text(elapsed),
	);
</script>

{#if visible}
	<details class="thinking">
		<summary
			>{label}{#if text}<span class="latest"
					>{' · ' + latest_line(text)}</span
				>{/if}</summary
		>
		{#if text}<p class="thinking-text">{text}</p>{/if}
	</details>
{/if}
