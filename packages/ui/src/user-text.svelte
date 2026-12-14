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
	import Code from './code.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		text,
		theme,
		open,
		max_lines = Infinity,
	}: {
		text: string;
		theme: CodeColors;
		// Ctrl+T flips every long message and thinking block; a click flips one.
		open: boolean;
		max_lines?: number;
	} = $props();

	const { Text, Span } = get_primitives();

	// As typed: fences and code spans are code, everything else is text. A
	// long message shows its first lines, like an inline diff.
	const capped = $derived(
		cap_message(split_message(text), max_lines),
	);

	const colors = $derived(markup_colors(theme));

	let flipped = $state(false);
	const shown = $derived(open !== flipped);
</script>

{#snippet blocks(list: MessageBlock[])}
	{#each list as block, i (i)}
		{#if block.kind === 'fence'}
			<!-- Code drops one closing newline; one more keeps a typed blank line. -->
			<Code code={block.code + '\n'} info={block.info} {theme} />
		{:else}
			<Text fg={theme.user} pre wrap
				>{#each block.pieces as piece, j (j)}{#if piece.code}<Span
							fg={colors.code}>{piece.text}</Span
						>{:else}{#each mention_parts(piece.text) as part, k (k)}{#if part.path}<Span
									fg={theme.accent}
									bold>{part.text}</Span
								>{:else}{part.text}{/if}{/each}{/if}{/each}</Text
			>
		{/if}
	{/each}
{/snippet}

{@render blocks(capped.head)}
{#if capped.hidden}
	<Text
		fg={theme.muted}
		content={(shown ? '▼ ' : '▶ ') +
			more_lines_text(capped.hidden) +
			(shown ? '' : more_lines_hint)}
		onclick={() => (flipped = !flipped)}
	/>
	{#if shown}{@render blocks(capped.rest)}{/if}
{/if}
