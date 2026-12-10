<script lang="ts">
	import {
		cap_message,
		more_lines_text,
		split_message,
		type MessageBlock,
	} from '@svarness/view';
	import Code from './code.svelte';

	// As an inline diff in the twin (`directives/diff-view.svelte`).
	let { text, max_lines = 40 }: { text: string; max_lines?: number } =
		$props();

	// As typed: fences and code spans are code, everything else is text. A
	// long message shows its first lines, like an inline diff.
	const capped = $derived(
		cap_message(split_message(text), max_lines),
	);
</script>

{#snippet blocks(list: MessageBlock[])}
	{#each list as block, i (i)}
		{#if block.kind === 'fence'}
			<!-- Code drops one closing newline, and a <pre> does not draw a last empty
				line, so a typed blank line at the end needs two more. -->
			<Code
				code={block.code +
					(block.code.endsWith('\n') ? '\n\n' : '\n')}
				info={block.info}
			/>
		{:else}
			<!-- Whitespace inside is shown (pre-wrap), so it stays on one line. A last
				newline would collapse, so a blank line at the end gets one more. -->
			<!-- prettier-ignore -->
			<p class="typed">{#each block.pieces as piece, j (j)}{#if piece.code}<code class="inline">{piece.text}</code>{:else}{piece.text}{#if piece.text.endsWith('\n') && j === block.pieces.length - 1}{'\n'}{/if}{/if}{/each}</p>
		{/if}
	{/each}
{/snippet}

{@render blocks(capped.head)}
{#if capped.hidden}
	<details class="diff-more">
		<summary>… {more_lines_text(capped.hidden)}</summary>
		{@render blocks(capped.rest)}
	</details>
{/if}
