<script lang="ts">
	import type { ContextBreakdown } from '@svarness/domain';
	import { compact, meter_text } from '@svarness/presentation';

	let { context }: { context: ContextBreakdown } = $props();
</script>

<section class="card">
	<h2>Context</h2>
	<p class="muted">
		{context.window
			? meter_text({
					used: context.used,
					window: context.window,
					percent: Math.round((context.used / context.window) * 100),
					warn: false,
				})
			: `${compact(context.used)} tokens`} at the last request. The breakdown
		scales the estimate ({compact(context.estimated)} tokens) to the actual
		input count.
	</p>
	<ul class="context-parts">
		{#each context.parts as part (part.label)}
			<li>
				<span class="amount">{compact(part.tokens)}</span>
				<span
					class="share"
					style:width="{(part.tokens / Math.max(1, context.used)) *
						12}rem"
				></span>
				<span class="label">{part.label}</span>
			</li>
		{/each}
	</ul>
</section>
