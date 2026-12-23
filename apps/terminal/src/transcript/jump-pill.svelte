<script lang="ts">
	import type { Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import type { ScrollWatch } from '../scroll-watch.svelte.ts';

	const { Box } = get_primitives();

	let {
		theme,
		scroll,
	}: {
		theme: Theme;
		scroll: ScrollWatch;
	} = $props();
</script>

{#if scroll.behind}
	<Box flexDirection="row" justifyContent="center" flexShrink={0}>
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
	</Box>
{/if}
