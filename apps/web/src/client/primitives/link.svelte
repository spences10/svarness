<script lang="ts">
	import type { LinkProps } from '@svarness/ui';
	import { safe_href } from '@svarness/views/runtime';
	import { text_style } from './style.ts';

	let { href, children, ...rest }: LinkProps = $props();

	// A web link, or the server's read-only view of a workspace file.
	const safe = $derived(
		safe_href(href, { mailto: true }) ??
			(href.startsWith('/file?path=') ? href : undefined),
	);
</script>

<a
	href={safe}
	style={text_style(rest)}
	target={safe ? '_blank' : undefined}
	rel="noopener noreferrer">{@render children?.()}</a
>
