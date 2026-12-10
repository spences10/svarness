<script lang="ts">
	import {
		notice_parts,
		type NoticeContent,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		notice,
		theme,
		margin_top = 0,
	}: {
		notice: NoticeContent;
		theme: ThemeColors;
		margin_top?: number;
	} = $props();

	const { Box, Text, Span, Link, link_href } = get_primitives();

	const lines = $derived(notice_parts(notice));
</script>

{#if lines.length}
	<Box marginTop={margin_top} flexShrink={0} scroll_x>
		{#each lines as parts, l (l)}
			<Text fg={theme.text} pre>
				{#each parts as part, i (i)}{#if part.href}<Link
							href={link_href(part.href)}
							fg={theme.accent}>{part.text}</Link
						>{:else if part.role === 'heading'}<Span
							bold
							fg={theme.accent}>{part.text}</Span
						>{:else if part.role === 'failure'}<Span fg={theme.danger}
							>{part.text}</Span
						>{:else}{part.text}{/if}{/each}
			</Text>
		{/each}
	</Box>
{/if}
