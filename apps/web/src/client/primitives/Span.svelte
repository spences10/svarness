<script lang="ts">
	import type { SpanProps } from '@svarness/ui';
	import { text_style } from './style';

	let { children, ...rest }: SpanProps = $props();
</script>

<span style={text_style(rest)}>{@render children?.()}</span>
