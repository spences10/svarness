<script lang="ts">
	import type { TextProps } from '@svarness/ui';

	let { fg, bg, bold, italic, pre, content, children }: TextProps =
		$props();
</script>

<text {fg} {bg} flexShrink={0} whiteSpace={pre ? 'pre' : 'normal'}
	>{#if bold || italic}<span {bold} {italic}
			>{#if children}{@render children()}{:else}{content}{/if}</span
		>{:else if children}{@render children()}{:else}{content}{/if}</text
>
