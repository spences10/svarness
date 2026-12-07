<script lang="ts">
	import { review_because_text } from '@svarness/view';
	import type { CommandRun } from '@svarness/core';

	let {
		run,
		label = '',
		onact,
	}: {
		run: CommandRun;
		// The agent it waits for and how many more wait behind it.
		label?: string;
		onact: (action: 'approve' | 'approve_all' | 'decline') => void;
	} = $props();
</script>

<section class="card review tone-warning" aria-label="Review command">
	<header>
		<strong>Run command</strong>
		<span class="muted">in {run.cwd}</span>
	</header>
	{#if label}<p class="muted">{label}</p>{/if}
	{#if run.reason}<p class="muted">
			{review_because_text}
			{run.reason}
		</p>{/if}
	<pre class="output">$ {run.command}</pre>
	<footer>
		<button
			type="button"
			class="primary"
			onclick={() => onact('approve')}>Run</button
		>
		<button type="button" onclick={() => onact('approve_all')}
			>Run all</button
		>
		<button
			type="button"
			class="danger-button"
			onclick={() => onact('decline')}>Decline</button
		>
	</footer>
</section>
