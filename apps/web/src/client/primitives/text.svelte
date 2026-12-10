<script lang="ts">
	import type { TextProps } from '@svarness/ui';
	import { text_style } from './style.ts';

	let { content, children, onclick, ...rest }: TextProps = $props();
</script>

{#snippet body()}
	{#if children}{@render children()}{:else}{content}{/if}
{/snippet}

{#if onclick}
	<div
		style="{text_style(rest)};cursor:pointer"
		role="button"
		tabindex="0"
		{onclick}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onclick();
			}
		}}
	>
		{@render body()}
	</div>
{:else}
	<div style={text_style(rest)}>{@render body()}</div>
{/if}
