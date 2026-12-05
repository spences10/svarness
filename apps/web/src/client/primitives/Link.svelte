<script lang="ts">
	import { safe_href } from '@sth/view';
	import type { LinkProps } from '@sth/ui';
	import { text_style } from './style';

	let { href, children, ...rest }: LinkProps = $props();
	const safe = $derived(safe_href(href));
</script>

<a
	href={safe}
	style={text_style(rest)}
	target={safe ? '_blank' : undefined}
	rel="noopener noreferrer">{@render children?.()}</a
>
