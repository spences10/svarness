<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { MouseButton } from 'opentui-svelte/core';
	import { on_text_click } from './text-click.ts';

	let {
		children,
		border,
		onclick,
		ontextclick,
		on_height,
		rounded,
		max_width,
		...rest
	}: BoxProps = $props();

	const edges = $derived.by(() => {
		if (border === true) return true;

		return border ? [...border] : undefined;
	});

	const text_click = on_text_click(() => ontextclick?.());

	function measure(this: { height: number }) {
		on_height?.(this.height);
	}
</script>

<box
	{...rest}
	onMouse={ontextclick ? text_click : undefined}
	onSizeChange={on_height ? measure : undefined}
	maxWidth={max_width}
	border={edges}
	borderStyle={rounded ? 'rounded' : undefined}
	onMouseDown={onclick
		? (e) => {
				if (e.button === MouseButton.LEFT) onclick();
			}
		: undefined}
>
	{@render children?.()}
</box>
