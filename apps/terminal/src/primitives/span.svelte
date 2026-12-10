<script lang="ts">
	import type { SpanProps } from '@svarness/ui';

	let { fg, bg, bold, italic, strike, children }: SpanProps =
		$props();
</script>

<span {fg} {bg} {bold} {italic} strikethrough={strike}
	>{@render children?.()}</span
>
