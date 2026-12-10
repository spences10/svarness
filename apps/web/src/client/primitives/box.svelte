<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { aria, box_style, title_style } from './style.ts';

	let {
		children,
		onclick,
		role,
		level,
		checked,
		expanded,
		decorative,
		title,
		titleColor: title_color,
		...rest
	}: BoxProps = $props();

	const meaning = $derived({
		role,
		level,
		checked,
		expanded,
		decorative,
	});
</script>

{#if onclick}
	<div
		style="{box_style({ ...rest, title })};cursor:pointer"
		role="button"
		{...aria(meaning, true)}
		tabindex="0"
		{onclick}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onclick();
			}
		}}
	>
		{#if title}<span
				style={title_style({ ...rest, titleColor: title_color })}
				>{title}</span
			>{/if}{@render children?.()}
	</div>
{:else}
	<div style={box_style({ ...rest, title })} {...aria(meaning)}>
		{#if title}<span
				style={title_style({ ...rest, titleColor: title_color })}
				>{title}</span
			>{/if}{@render children?.()}
	</div>
{/if}
