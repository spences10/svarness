<script lang="ts">
	import type { ScrollProps } from '@svarness/ui';
	import { box_style } from './style.ts';

	let { children, scrollbar, label, ...rest }: ScrollProps = $props();

	// min-height and flex-shrink: a flex child may shrink below its content, or
	// it never scrolls. Last, so a flexShrink={0} in rest cannot stop it.
	const style = $derived(
		[
			box_style(rest),
			'min-height:0',
			'flex-shrink:1',
			'overflow-y:auto',
			scrollbar
				? `scrollbar-color:${scrollbar.thumb} ${scrollbar.track}`
				: '',
		]
			.filter(Boolean)
			.join(';'),
	);
</script>

<div {style} role={label ? 'region' : undefined} aria-label={label}>
	{@render children?.()}
</div>
