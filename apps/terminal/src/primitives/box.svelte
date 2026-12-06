<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { MouseButton } from 'opentui-svelte/core';

	let { children, border, onclick, ...rest }: BoxProps = $props();

	const edges = $derived.by(() => {
		if (border === true) return true;

		return border ? [...border] : undefined;
	});
</script>

<box
	{...rest}
	border={edges}
	onMouseDown={onclick
		? (e) => {
				if (e.button === MouseButton.LEFT) onclick();
			}
		: undefined}>{@render children?.()}</box
>
