<script lang="ts">
	import type { BoxProps } from '@sth/ui';
	import { box_style } from './style';

	let { children, onclick, ...rest }: BoxProps = $props();
</script>

{#if onclick}
	<div
		style="{box_style(rest)};cursor:pointer"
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
		{@render children?.()}
	</div>
{:else}
	<div style={box_style(rest)}>{@render children?.()}</div>
{/if}
