<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { MouseButton, type MouseEvent } from 'opentui-svelte/core';

	// scroll_x is the page's: OpenTUI has no sideways scroll. So are the props
	// for assistive technology; none may reach the element.
	let {
		children,
		border,
		onclick,
		ontextclick,
		rounded,
		max_width,
		scroll_x: _,
		// The page's, for assistive technology.
		role: _role,
		level: _level,
		checked: _checked,
		expanded: _expanded,
		decorative: _decorative,
		...rest
	}: BoxProps = $props();

	const edges = $derived.by(() => {
		if (border === true) return true;

		return border ? [...border] : undefined;
	});

	// OpenTUI starts a selection even on a plain text click. Wait for
	// release in the same cell, and cancel on any intervening drag.
	let press: MouseEvent | undefined;

	function text_click(event: MouseEvent) {
		if (event.button !== MouseButton.LEFT) return;

		if (event.type === 'down') press = event;

		if (event.type === 'drag') press = undefined;

		if (event.type !== 'up') return;

		const start = press;
		press = undefined;

		if (start?.x === event.x && start.y === event.y) ontextclick?.();
	}
</script>

<box
	{...rest}
	onMouse={ontextclick ? text_click : undefined}
	maxWidth={max_width}
	border={edges}
	borderStyle={rounded ? 'rounded' : undefined}
	onMouseDown={onclick
		? (e) => {
				if (e.button === MouseButton.LEFT) onclick();
			}
		: undefined}>{@render children?.()}</box
>
