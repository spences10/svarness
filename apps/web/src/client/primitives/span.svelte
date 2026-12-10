<script lang="ts">
	import type { SpanProps } from '@svarness/ui';
	import { aria, text_style } from './style.ts';

	let { children, role, decorative, ...rest }: SpanProps = $props();
</script>

<span
	style={text_style(rest) || undefined}
	{...aria({ role, decorative })}>{@render children?.()}</span
>
