<script lang="ts">
	import type { Theme } from '@svarness/view';
	import type { ScrollWatch } from './scroll-watch.svelte.ts';

	let {
		theme,
		scroll,
		hidden = false,
	}: {
		theme: Theme;
		scroll: ScrollWatch;
		hidden?: boolean;
	} = $props();
</script>

{#if scroll.behind && !hidden}
	<box flexDirection="row" justifyContent="center" flexShrink={0}>
		<text
			fg={theme.background}
			bg={theme.accent}
			flexShrink={0}
			onMouseDown={(e) => {
				e.preventDefault();
				scroll.bottom();
			}}
			content=" Jump to bottom (Ctrl+End) ↓ "
			selectable={false}
		></text>
	</box>
{/if}
