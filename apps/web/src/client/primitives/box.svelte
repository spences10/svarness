<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { on } from 'svelte/events';
	import { aria, box_style, title_style } from './style.ts';

	let {
		children,
		onclick,
		ontextclick,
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

	// Browsers fire click after a drag, and can clear a previous selection
	// only after the click. Check the gesture, not the selected text.
	function text_click(node: HTMLElement) {
		let press: MouseEvent | undefined;

		const down = on(node, 'mousedown', (event) => {
			press = event;
		});

		const click = on(node, 'click', (event) => {
			const start = press;
			press = undefined;

			if (
				start?.clientX === event.clientX &&
				start.clientY === event.clientY
			)
				ontextclick?.();
		});

		return () => {
			down();
			click();
		};
	}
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
	<div
		style="{box_style({ ...rest, title })}{ontextclick
			? ';cursor:pointer'
			: ''}"
		{...aria(meaning)}
		{@attach ontextclick && text_click}
	>
		{#if title}<span
				style={title_style({ ...rest, titleColor: title_color })}
				>{title}</span
			>{/if}{@render children?.()}
	</div>
{/if}
