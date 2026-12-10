<script lang="ts">
	import { MarkdownDocument } from '@svarness/markdown';
	import { onMount } from 'svelte';
	import type { WireThinking } from '../../wire/index.ts';
	import Markdown from './markdown.svelte';
	import {
		latest_line,
		no_reasoning_text,
		thinking_label,
		waiting_text,
	} from '@svarness/view';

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

	const doc = $derived(
		text ? MarkdownDocument.parse(text) : undefined,
	);

	const visible = $derived(active || !!text || elapsed >= 1000);

	const label = $derived(thinking_label(active, elapsed));
</script>

{#if visible}
	<details class="thinking">
		<summary
			>{label}{#if text}<span class="latest"
					>{' · ' + latest_line(text)}</span
				>{/if}</summary
		>
		<div class="thinking-text">
			{#if doc}
				<Markdown node={doc.root} streaming={active} />
			{:else}
				<p>{active ? waiting_text : no_reasoning_text}</p>
			{/if}
		</div>
	</details>
{/if}
