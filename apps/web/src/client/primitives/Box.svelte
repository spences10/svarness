<script lang="ts">
	import type { BoxProps } from '@sth/ui';
	import { box_style } from './style';

	let { children, ...rest }: BoxProps = $props();
</script>

<div style={box_style(rest)}>{@render children?.()}</div>
