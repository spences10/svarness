<script lang="ts">
	import { safe_href } from '@svarness/views/runtime';
	import type { LinkProps } from '@svarness/ui';
	import { text_style } from './style.ts';

	let { href, children, ...rest }: LinkProps = $props();
	const safe = $derived(safe_href(href, { mailto: true }));
</script>

<a
	href={safe}
	style={text_style(rest)}
	target={safe ? '_blank' : undefined}
	rel="noopener noreferrer">{@render children?.()}</a
>
