<script lang="ts">
	import type { BoxProps } from '@sth/ui';

	let { children, border, ...rest }: BoxProps = $props();
</script>

<box
	{...rest}
	border={border === true ? true : border ? [...border] : undefined}
	>{@render children?.()}</box
>
