<script lang="ts">
	import type { SpanProps } from '@svarness/ui';

	let { fg, bg, bold, italic, children }: SpanProps = $props();
</script>

<span {fg} {bg} {bold} {italic}>{@render children?.()}</span>
