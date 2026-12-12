<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { MouseButton } from 'opentui-svelte/core';

	// scroll_x is the page's: OpenTUI has no sideways scroll. So are the props
	// for assistive technology; none may reach the element.
	let {
		children,
		border,
		onclick,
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
</script>

<box
	{...rest}
	maxWidth={max_width}
	border={edges}
	borderStyle={rounded ? 'rounded' : undefined}
	onMouseDown={onclick
		? (e) => {
				if (e.button === MouseButton.LEFT) onclick();
			}
		: undefined}>{@render children?.()}</box
>
