<script lang="ts">
	import type { TextProps } from '@svarness/ui';
	import { text_style } from './style.ts';

	let { content, children, ...rest }: TextProps = $props();
</script>

<div style={text_style(rest)}>
	{#if children}{@render children()}{:else}{content}{/if}
</div>
