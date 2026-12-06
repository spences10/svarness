<script lang="ts">
	import type { BoxProps } from '@svarness/ui';
	import { MouseButton } from 'opentui-svelte/core';

	let { children, border, onclick, ...rest }: BoxProps = $props();
</script>

<box
	{...rest}
	border={border === true ? true : border ? [...border] : undefined}
	onMouseDown={onclick
		? (e) => {
				if (e.button === MouseButton.LEFT) onclick();
			}
		: undefined}>{@render children?.()}</box
>
