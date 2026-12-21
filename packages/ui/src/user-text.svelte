<script lang="ts">
	import {
		cap_message,
		markup_colors,
		mention_parts,
		more_lines_hint,
		more_lines_text,
		split_message,
		type CodeColors,
		type MessageBlock,
	} from '@svarness/presentation';
	import ActivityRow from './activity-row.svelte';
	import { get_primitives } from './primitives.ts';
	import StyledText from './styled-text.svelte';

	let {
		text,
		theme,
		open,
		max_lines = Infinity,
	}: {
		text: string;
		theme: CodeColors;
		open: boolean;
		max_lines?: number;
	} = $props();

	const { Text, Span } = get_primitives();

	const capped = $derived(
		cap_message(split_message(text), max_lines),
	);

	const colors = $derived(markup_colors(theme));
</script>

{#snippet blocks(list: MessageBlock[])}
	{#each list as block, i (i)}
		{#if block.kind === 'fence'}
			<StyledText
				code={block.code + '\n'}
				info={block.info}
				{theme}
			/>
		{:else}
			<Text fg={theme.user} pre wrap>
				{#each block.pieces as piece, j (j)}{#if piece.code}<Span
							fg={colors.code}
						>
							{piece.text}
						</Span>{:else}{#each mention_parts(piece.text) as part, k (k)}{#if part.path}<Span
									fg={theme.accent}
									bold
								>
									{part.text}
								</Span>{:else}{part.text}{/if}{/each}{/if}{/each}
			</Text>
		{/if}
	{/each}
{/snippet}

{@render blocks(capped.head)}
{#if capped.hidden}
	<ActivityRow {theme} {open} inline large tone="muted">
		{#snippet label(shown)}
			{more_lines_text(capped.hidden)}{shown ? '' : more_lines_hint}
		{/snippet}
		{@render blocks(capped.rest)}
	</ActivityRow>
{/if}
