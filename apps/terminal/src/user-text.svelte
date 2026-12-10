<script lang="ts">
	import {
		cap_message,
		markup_colors,
		more_lines_hint,
		more_lines_text,
		split_message,
		type MessageBlock,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import Code from './code.svelte';

	let {
		text,
		theme,
		open,
		max_lines = Infinity,
	}: {
		text: string;
		theme: Theme;
		// Ctrl+T flips every long message and thinking block; a click flips one.
		open: boolean;
		max_lines?: number;
	} = $props();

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
			<text fg={theme.user} whiteSpace="pre" wrapMode="word"
				>{#each block.pieces as piece, j (j)}{#if piece.code}<span
							fg={colors.code}>{piece.text}</span
						>{:else}{piece.text}{/if}{/each}</text
			>
		{/if}
	{/each}
{/snippet}

{@render blocks(capped.head)}
{#if capped.hidden}
	<text
		fg={theme.muted}
		content={(shown ? '▼ ' : '▶ ') +
			more_lines_text(capped.hidden) +
			(shown ? '' : more_lines_hint)}
		selectable={false}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) flipped = !flipped;
		}}
	></text>
	{#if shown}{@render blocks(capped.rest)}{/if}
{/if}
